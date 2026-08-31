/**
 * 校招岗位匹配：硬性过滤 + JD 垂直度校验（不看岗位名称花架子）
 */
import {
  parseJobRequiredEducation,
  educationLabel,
  isEducationEligible,
} from "./education.mjs";
import {
  parseJobSchoolRequirement,
  isSchoolEligible,
} from "./school-tier.mjs";
import { isCampusJob } from "./campus-filter.mjs";
import { analyzeProfile } from "./profile-analyzer.mjs";
import { scoreVerticalAlignment, deriveVerticalDirection } from "./vertical-filter.mjs";

const EXCLUDE_TITLE = /纯销售|销售管培|服务营销|行政|财务|会计|主播|艺人|编导|直播运营|商务拓展|售前支持|IT售前|人力资源|HR专员|招聘专员|管培生|公关岗|产品管理岗|founder|words|领英专访|质量储干|数据分析-/;

function matchLevel(score) {
  if (score >= 90) return "强垂直";
  if (score >= 75) return "高匹配";
  if (score >= 60) return "弱垂直";
  if (score >= 40) return "低匹配";
  return "不匹配";
}

/** 从 Inbox 构建宏观画像（兼容旧调用名） */
export function buildProfileFromInbox(inbox) {
  const profile = analyzeProfile(inbox);
  profile.verticalDirection = deriveVerticalDirection(profile, inbox);
  return profile;
}

/** Step 1：硬性过滤（校招/学历/院校/职能排除） */
export function hardFilterJob(job, profile) {
  const title = job.title ?? "";
  const duty = job.duty ?? "";
  const require = job.require ?? "";
  const blob = `${title} ${duty} ${require}`;

  if (EXCLUDE_TITLE.test(title)) {
    return { pass: false, reason: "岗位类型排除（销售/职能类）", step: "1.0" };
  }
  if (!isCampusJob(job)) {
    return { pass: false, reason: "招聘类型为社招或要求多年工作经验", step: "1.1" };
  }

  const jobEdu = parseJobRequiredEducation(title, duty, require, job.education);
  if (jobEdu && profile.resumeEducation && !isEducationEligible(profile.resumeEducation, jobEdu)) {
    return {
      pass: false,
      reason: `学历硬性不符：要求${educationLabel(jobEdu)}，简历${educationLabel(profile.resumeEducation)}`,
      step: "1.2",
    };
  }

  const schoolReq = parseJobSchoolRequirement(blob);
  if (schoolReq && !isSchoolEligible(profile.school.tier, schoolReq)) {
    return {
      pass: false,
      reason: `院校硬性不符：要求${schoolReq === "985" ? "985" : "211/双一流"}，${profile.school.name || "院校"}为${profile.school.tier === "regular" ? "普通本科" : profile.school.tier}`,
      step: "1.2",
    };
  }

  return { pass: true };
}

/** 垂直度 + 硬性过滤 → 最终得分（≥60 进 Outbox） */
export function scoreJob(job, profile) {
  const filter = hardFilterJob(job, profile);
  if (!filter.pass) return { filtered: true, ...filter, score: 0 };

  const vertical = scoreVerticalAlignment(job, profile);
  if (vertical.filtered || vertical.vertical_score < 60) {
    return {
      filtered: true,
      reason: vertical.discard_reason ?? "垂直度不足",
      step: "1.3",
      score: vertical.vertical_score ?? 0,
      vertical_score: vertical.vertical_score,
    };
  }

  let score = vertical.vertical_score;
  if (profile.preferLocation) {
    const blob = `${job.duty ?? ""} ${job.require ?? ""}`;
    if (blob.includes(profile.preferLocation)) score = Math.min(100, score + 3);
  }
  score = Math.min(98, Math.max(60, Math.round(score)));

  return {
    filtered: false,
    score,
    vertical_score: vertical.vertical_score,
    vertical_level: vertical.vertical_level,
    matchLevel: matchLevel(score),
    reason: vertical.match_reason,
    evidence: vertical.evidence,
    directionTier: vertical.vertical_level === "强垂直" ? "primary" : "secondary",
    direction_tag: vertical.direction_tag ?? null,
    hits: profile.targetTokens.filter((t) =>
      `${job.title} ${job.duty} ${job.require}`.toLowerCase().includes(t.toLowerCase()),
    ),
    eduNote: null,
  };
}

export function buildMatchAnalysis(job, scored, metaText, candidateCount) {
  const dutyBrief = (job.duty ?? "").replace(/\r\n/g, " ").slice(0, 100);
  const fullTag = (job.duty?.length ?? 0) + (job.require?.length ?? 0) >= 80 ? "已读完整 JD。" : "";
  const levelTag = scored.vertical_level ?? scored.matchLevel ?? "匹配";
  const evidence = scored.evidence ? `JD证据：${scored.evidence.slice(0, 80)}…` : "";
  const dirTag = scored.direction_tag ? `方向：${scored.direction_tag}。` : "";
  return (
    `垂直校验（${scored.score}%·${levelTag}）：${job.title.replace(/\s*\n?\s*置顶\s*$/i, "").trim()}。` +
    `${fullTag}${dirTag}${scored.reason}。${evidence ? `${evidence}` : ""}` +
    `${dutyBrief ? `职责摘要：${dutyBrief}…` : ""}（${metaText}，候选 ${candidateCount} 条）`
  );
}

// 兼容旧引用
export { classifyJobDirection } from "./profile-analyzer.mjs";
