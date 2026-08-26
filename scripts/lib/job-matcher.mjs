/**
 * 校招岗位匹配：宏观画像 + 方向一致即推荐（仅保留校招/学历硬性过滤）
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
import { analyzeProfile, classifyJobDirection } from "./profile-analyzer.mjs";

const EXCLUDE_TITLE = /纯销售|销售管培|行政|财务|会计|主播|艺人|编导|直播运营|商务拓展|售前支持|IT售前|人力资源|HR专员|招聘专员/;

function matchLevel(score) {
  if (score >= 85) return "极高匹配";
  if (score >= 75) return "高匹配";
  if (score >= 60) return "中等匹配";
  if (score >= 40) return "低匹配";
  return "不匹配";
}

/** 从 Inbox 构建宏观画像（兼容旧调用名） */
export function buildProfileFromInbox(inbox) {
  return analyzeProfile(inbox);
}

/** Step 1：硬性过滤 */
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

function targetKeywordScore(title, blob, profile) {
  if (!profile.targetTokens?.length) return 0;
  const text = `${title} ${blob}`.toLowerCase();
  let hit = 0;
  for (const tok of profile.targetTokens) {
    if (text.includes(tok.toLowerCase())) hit++;
  }
  return Math.round(12 * (hit / profile.targetTokens.length));
}

/** Step 4：方向一致即推荐，不卡具体技能 */
export function scoreJob(job, profile) {
  const filter = hardFilterJob(job, profile);
  if (!filter.pass) return { filtered: true, ...filter, score: 0 };

  const title = job.title ?? "";
  const duty = job.duty ?? "";
  const require = job.require ?? "";
  const blob = `${title}\n${duty}\n${require}`;

  const { tier, hits, reason: tierReason } = classifyJobDirection(job, profile);

  if (tier === "avoid") {
    return {
      filtered: true,
      reason: tierReason ?? `方向不符：主方向「${profile.mainDirection}」`,
      step: "1.3",
      score: 0,
    };
  }

  let score;
  let reason;
  switch (tier) {
    case "primary":
      score = 78 + targetKeywordScore(title, blob, profile);
      reason = tierReason ?? `主方向「${profile.mainDirection}」一致`;
      break;
    case "secondary":
      score = 68 + targetKeywordScore(title, blob, profile);
      reason = tierReason ?? `辅助方向匹配（${profile.auxiliaryTags.join("、")}）`;
      break;
    default:
      return { filtered: true, reason: "方向关联度不足", step: "1.3", score: 0 };
  }

  if (profile.preferLocation && blob.includes(profile.preferLocation)) score += 3;
  score = Math.min(95, Math.max(60, Math.round(score)));

  return {
    filtered: false,
    score,
    matchLevel: matchLevel(score),
    reason,
    directionTier: tier,
    directionHits: hits,
    hits: profile.targetTokens.filter((t) => blob.toLowerCase().includes(t.toLowerCase())),
    eduNote: null,
  };
}

export function buildMatchAnalysis(job, scored, metaText, candidateCount) {
  const dutyBrief = (job.duty ?? "").replace(/\r\n/g, " ").slice(0, 100);
  const fullTag = (job.duty?.length ?? 0) + (job.require?.length ?? 0) >= 80 ? "已读完整 JD。" : "";
  const tierTag =
    scored.directionTier === "primary"
      ? "主方向一致"
      : scored.directionTier === "secondary"
        ? "辅助方向"
        : "领域相关";
  return (
    `二次解析（${scored.score}%·${scored.matchLevel}）：${job.title.replace(/\s*\n?\s*置顶\s*$/i, "").trim()}。` +
    `${fullTag}${tierTag}：${scored.reason}。` +
    `${dutyBrief ? `职责摘要：${dutyBrief}…` : ""}（${metaText}，候选 ${candidateCount} 条）`
  );
}
