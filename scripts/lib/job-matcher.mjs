/**
 * 校招岗位匹配：Step1 硬性过滤 → Step2 JD 解析 → Step3 简历映射 → Step4 加权评分
 */
import {
  parseResumeEducation,
  parseJobRequiredEducation,
  educationLabel,
  isEducationEligible,
} from "./education.mjs";
import {
  parseResumeSchool,
  parseJobSchoolRequirement,
  isSchoolEligible,
  schoolTier,
} from "./school-tier.mjs";
import { isCampusJob } from "./campus-filter.mjs";

const EXCLUDE_TITLE = /纯销售|销售管培|行政|财务|会计|主播|艺人|编导|直播运营|商务拓展|售前支持|IT售前/;

const HARD_CLAUSE =
  /掌握|精通|熟练(?:掌握|使用)?|具备|必须|需要有|扎实的|熟悉(?!.*优先)|了解(?!.*优先|.*更佳)/;
const BONUS_CLAUSE = /优先|加分|更佳|了解即可|有.*者优先|熟悉.*优先/;

const SKILL_LEXICON = [
  "c++", "c#", "python", "java", "go", "rust", "javascript", "typescript", "matlab",
  "linux", "嵌入式", "qt", "socket", "epoll", "mysql", "redis", "kubernetes", "k8s",
  "docker", "ffmpeg", "sqlite", "cmake", "gdb", "isp", "cmos", "camera", "sensor",
  "imatest", "iq", "画质", "影像", "图像", "光学", "色彩", "图卡", "rk3576", "adb",
  "ethercat", "soem", "fpga", "verilog", "dsp", "bsp", "驱动", "上位机", "spring",
  "微服务", "分布式", "算法", "机器学习", "深度学习", "opencv", "halcon",
];

function norm(s) {
  return (s ?? "").toLowerCase().replace(/\s+/g, "");
}

function splitClauses(text) {
  return (text ?? "")
    .replace(/\r\n/g, "\n")
    .split(/\n+|(?<=\d)[、.．)）]|；|;/)
    .map((s) => s.replace(/^\d+[、.．)）\s]*/, "").trim())
    .filter((s) => s.length >= 4 && !/^备注|^说明/.test(s));
}

function extractTerms(clause, extraSkills = []) {
  const lower = clause.toLowerCase();
  const terms = [];
  for (const s of [...SKILL_LEXICON, ...extraSkills]) {
    const n = norm(s);
    if (n.length >= 2 && lower.includes(n)) terms.push(s);
  }
  for (const m of clause.matchAll(/\b[A-Za-z][A-Za-z0-9+#/.-]{1,24}\b/g)) {
    const t = m[0];
    if (t.length >= 2) terms.push(t);
  }
  return [...new Set(terms)];
}

function isEduClause(clause) {
  return /学历|学位|本科|硕士|博士|211|985|双一流|院校|毕业/.test(clause);
}

/** Step 2：解析 JD 硬性要求与加分项 */
export function parseJdRequirements(jdText, profileSkills = []) {
  const hard = [];
  const bonus = [];
  for (const clause of splitClauses(jdText)) {
    if (isEduClause(clause)) continue;
    const terms = extractTerms(clause, profileSkills);
    if (!terms.length && !HARD_CLAUSE.test(clause) && !BONUS_CLAUSE.test(clause)) continue;
    const item = { text: clause, terms: terms.length ? terms : [clause.slice(0, 20)] };
    if (BONUS_CLAUSE.test(clause) && !HARD_CLAUSE.test(clause)) bonus.push(item);
    else hard.push(item);
  }
  return { hard, bonus };
}

function resumeHasSkill(term, profile) {
  const n = norm(term);
  if (!n || n.length < 2) return false;
  return profile.skillSet.has(n) || profile.corpus.includes(n);
}

function clauseHit(item, profile) {
  return item.terms.some((t) => resumeHasSkill(t, profile));
}

/** Step 3：从 Inbox 简历构建能力画像 */
export function buildProfileFromInbox(inbox) {
  const target = inbox.resume?.targetRoles ?? "";
  const raw = inbox.resume?.rawText ?? "";
  const notes = inbox.resume?.notes ?? "";
  const corpus = `${target} ${notes} ${raw}`.toLowerCase();

  const targetTokens = target
    .split(/[/、,，|；;\n|]+/)
    .map((s) => s.replace(/^意向岗位[：:]\s*/, "").trim())
    .filter((s) => s.length >= 2);

  const dynamicSkills = [];
  for (const lex of SKILL_LEXICON) {
    if (corpus.includes(norm(lex))) dynamicSkills.push(lex);
  }
  for (const tok of targetTokens) {
    if (tok.length >= 2) dynamicSkills.push(tok);
  }

  const skillSet = new Set(dynamicSkills.map(norm));
  const school = parseResumeSchool(raw);

  return {
    targetTokens,
    skillSet,
    skills: [...skillSet],
    corpus,
    resumeEducation: parseResumeEducation(raw, notes),
    school,
    preferLocation: /深圳/.test(notes) ? "深圳" : "",
  };
}

/** Step 1：硬性过滤，不通过则返回 reason */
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

function titleMatchesIntent(title, profile) {
  const t = title.toLowerCase();
  for (const tok of profile.targetTokens) {
    const n = tok.toLowerCase();
    if (n.length >= 2 && t.includes(n)) return true;
  }
  const corpus = profile.corpus;
  if (/影像|图像|iq|画质|光学|camera|isp|评测|测试/.test(corpus)) {
    return /影像|图像|iq|画质|光学|camera|isp|评测|测试|sensor|模组|调试/.test(t);
  }
  if (/嵌入式|c\+\+|linux|qt/.test(corpus)) {
    return /嵌入式|c\+\+|linux|qt|软件|驱动|固件|bsp|上位机|arm|mcu/.test(t);
  }
  if (/后端|java|go/.test(corpus)) {
    return /后端|java|go|开发|软件|server/.test(t);
  }
  return profile.targetTokens.length === 0;
}

function hardScorePart(hit, total, dealBreaker) {
  if (total === 0) return { points: 12, rate: 0, dealBreaker: false };
  const rate = hit / total;
  if (dealBreaker) return { points: Math.min(35, Math.round(rate * 35)), rate, dealBreaker: true };
  if (rate >= 0.9) return { points: 60, rate, dealBreaker: false };
  if (rate >= 0.7) return { points: 45, rate, dealBreaker: false };
  if (rate >= 0.5) return { points: 30, rate, dealBreaker: false };
  return { points: 15, rate, dealBreaker: false };
}

function bonusScorePart(hit, total) {
  if (total === 0) return 8;
  return Math.round(15 * (hit / total));
}

function targetScorePart(profile, title, blob) {
  if (!profile.targetTokens.length) return 8;
  const text = `${title} ${blob}`.toLowerCase();
  let hit = 0;
  for (const tok of profile.targetTokens) {
    if (text.includes(tok.toLowerCase())) hit++;
  }
  return Math.round(15 * (hit / profile.targetTokens.length));
}

function eduScorePart(profile, blob) {
  const jobEdu = parseJobRequiredEducation(blob);
  const schoolReq = parseJobSchoolRequirement(blob);
  if (!jobEdu && !schoolReq) return 8;
  let score = 8;
  if (schoolReq === "985" && profile.school.tier === "985") score = 10;
  else if (schoolReq && profile.school.tier === "211") score = 9;
  else if (schoolReq && profile.school.tier === "regular") score = 6;
  else if (jobEdu && profile.resumeEducation >= jobEdu) score = Math.max(score, 8);
  return score;
}

function matchLevel(score) {
  if (score >= 90) return "极高匹配";
  if (score >= 75) return "高匹配";
  if (score >= 60) return "中等匹配";
  if (score >= 40) return "低匹配";
  return "不匹配";
}

/** Step 4：对通过 Step1 的岗位评分 */
export function scoreJob(job, profile) {
  const filter = hardFilterJob(job, profile);
  if (!filter.pass) return { filtered: true, ...filter, score: 0 };

  const title = job.title ?? "";
  const duty = job.duty ?? "";
  const require = job.require ?? "";
  const blob = `${title}\n${duty}\n${require}`;

  const { hard, bonus } = parseJdRequirements(require || duty || blob, profile.skills);
  const hardHit = hard.filter((h) => clauseHit(h, profile));
  const hardMiss = hard.filter((h) => !clauseHit(h, profile));
  const dealBreaker = hardMiss.length > 0 && hard.length > 0;

  const hardPart = hardScorePart(hardHit.length, hard.length, dealBreaker);
  const bonusHit = bonus.filter((b) => clauseHit(b, profile));
  const bonusPart = bonusScorePart(bonusHit.length, bonus.length);
  const targetPart = targetScorePart(profile, title, blob);
  const eduPart = eduScorePart(profile, blob);

  let score = hardPart.points + bonusPart + targetPart + eduPart;
  if (dealBreaker) score = Math.min(score, 35);
  if (!titleMatchesIntent(title, profile)) score = Math.min(score, 45);
  if (hard.length > 0 && hardHit.length === 0) score = Math.min(score, 35);
  if (profile.preferLocation && blob.includes(profile.preferLocation)) score += 3;
  score = Math.min(98, Math.max(0, Math.round(score)));

  const missedTerms = hardMiss.flatMap((h) => h.terms).slice(0, 4);
  const hitTerms = hardHit.flatMap((h) => h.terms).slice(0, 6);
  let reason = `硬性技能 ${hardHit.length}/${hard.length}（${Math.round(hardPart.rate * 100)}%）`;
  if (dealBreaker && missedTerms.length) reason += `；关键缺失：${missedTerms.join("、")}`;
  if (bonus.length) reason += `；加分项 ${bonusHit.length}/${bonus.length}`;
  if (targetPart >= 10) reason += "；意向关键词命中";

  return {
    filtered: false,
    score,
    matchLevel: matchLevel(score),
    reason,
    hardRequirements: {
      total: hard.length,
      hit: hardHit.length,
      missed: missedTerms,
      dealBreaker,
    },
    bonusItems: { total: bonus.length, hit: bonusHit.length },
    hits: hitTerms,
    eduNote: null,
  };
}

export function buildMatchAnalysis(job, scored, metaText, candidateCount) {
  const dutyBrief = (job.duty ?? "").replace(/\r\n/g, " ").slice(0, 100);
  const fullTag = (job.duty?.length ?? 0) + (job.require?.length ?? 0) >= 80 ? "已读完整 JD。" : "";
  const dealTag = scored.hardRequirements?.dealBreaker ? "关键技能缺失，已封顶。" : "";
  return (
    `二次解析（${scored.score}%·${scored.matchLevel}）：${job.title.replace(/\s*\n?\s*置顶\s*$/i, "").trim()}。` +
    `${fullTag}${scored.reason}。${dealTag}` +
    `${dutyBrief ? `职责摘要：${dutyBrief}…` : ""}（${metaText}，候选 ${candidateCount} 条）`
  );
}
