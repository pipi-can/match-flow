/** 学历等级：数值越大要求越高 */
const LEVEL = { 专科: 1, 大专: 1, 高职: 1, 本科: 2, 学士: 2, 硕士: 3, 研究生: 3, 博士: 4 };

const LABEL = ["", "专科", "本科", "硕士", "博士"];

/** 从简历文本推断最高学历（默认 0=未识别） */
export function parseResumeEducation(rawText = "", notes = "") {
  const text = `${rawText}\n${notes}`;
  const section =
    text.match(/教育背景[\s\S]*?(?=自我评价|项目经历|实习经历|工作经历|技能|$)/i)?.[0] ?? text;

  let level = 0;
  if (/博士/.test(section)) level = Math.max(level, 4);
  if (/硕士|研究生/.test(section)) level = Math.max(level, 3);
  if (/本科|学士/.test(section)) level = Math.max(level, 2);
  if (/专科|大专|高职/.test(section)) level = Math.max(level, 1);

  // 仅有「xx大学 + 专业」且无更高学历表述时，按本科在读/应届推断
  if (level === 0 && /(?:大学|学院)/.test(section) && /(?:工程|科学|技术|学|管理)/.test(section)) {
    level = 2;
  }
  return level;
}

/** 从岗位标题/JD/结构化字段推断最低学历要求（0=未写明） */
export function parseJobRequiredEducation(...parts) {
  const text = parts.filter(Boolean).join(" ");
  if (!text.trim()) return 0;

  const suffix = text.match(/[-—－|｜](博士|硕士|本科|专科|大专)/);
  if (suffix) return LEVEL[suffix[1]] ?? 0;

  if (/博士(?:及以上|以上|学位|研究生)?/.test(text)) return 4;
  if (/硕士(?:及以上|以上|学位)?/.test(text)) return 3;
  if (/研究生(?:及以上|以上|学历)/.test(text)) return 3;
  if (/本科(?:及以上|以上|学位)?/.test(text)) return 2;
  if (/专科(?:及以上|以上)?|大专/.test(text)) return 1;

  return 0;
}

/** 岗位学历要求是否不超过简历最高学历 */
export function isEducationEligible(resumeLevel, jobRequiredLevel) {
  if (!jobRequiredLevel) return true;
  if (!resumeLevel) return jobRequiredLevel <= 2;
  return jobRequiredLevel <= resumeLevel;
}

export function educationLabel(level) {
  return LABEL[level] ?? "未知";
}

export function jobEducationReason(resumeLevel, jobRequiredLevel) {
  if (isEducationEligible(resumeLevel, jobRequiredLevel)) return null;
  return `岗位要求${educationLabel(jobRequiredLevel)}，高于简历${educationLabel(resumeLevel)}`;
}
