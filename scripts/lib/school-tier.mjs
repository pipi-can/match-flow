/** 985/211 院校名（精确匹配，避免「桂林电子科技大学」误判为成电 985） */
const S985 = [
  "清华大学", "北京大学", "复旦大学", "上海交通大学", "浙江大学", "南京大学", "中国科学技术大学",
  "哈尔滨工业大学", "西安交通大学", "中国人民大学", "北京航空航天大学", "北京师范大学",
  "同济大学", "南开大学", "武汉大学", "华中科技大学", "中山大学", "四川大学", "吉林大学",
  "厦门大学", "山东大学", "中南大学", "东南大学", "天津大学", "大连理工大学", "西北工业大学",
  "华南理工大学", "北京理工大学", "重庆大学", "电子科技大学", "湖南大学", "东北大学",
  "兰州大学", "中国海洋大学", "西北农林科技大学", "中央民族大学", "中国农业大学", "国防科技大学",
  "华东师范大学", "中国矿业大学", "中国地质大学", "中国石油大学",
];

const S211_EXTRA = [
  "北京交通大学", "北京工业大学", "北京科技大学", "北京化工大学", "北京邮电大学",
  "北京林业大学", "北京中医药大学", "北京外国语大学", "中国传媒大学", "中央财经大学",
  "对外经济贸易大学", "北京体育大学", "中央音乐学院", "中国政法大学", "华北电力大学",
  "南京航空航天大学", "南京理工大学", "河海大学", "江南大学", "南京农业大学",
  "中国药科大学", "南京师范大学", "苏州大学", "安徽大学", "合肥工业大学",
  "福州大学", "南昌大学", "郑州大学", "武汉理工大学", "华中农业大学", "华中师范大学",
  "中南财经政法大学", "湖南师范大学", "暨南大学", "华南师范大学", "广西大学",
  "西南交通大学", "西南大学", "四川农业大学", "西南财经大学", "云南大学",
  "贵州大学", "西北大学", "西安电子科技大学", "长安大学", "陕西师范大学",
  "新疆大学", "石河子大学", "海南大学", "宁夏大学", "青海大学", "西藏大学",
  "内蒙古大学", "辽宁大学", "大连海事大学", "东北林业大学", "东北农业大学",
  "哈尔滨工程大学", "延边大学", "东北师范大学", "上海大学",
];

function matchesSchool(name, listed) {
  if (!name || !listed) return false;
  if (name === listed) return true;
  const rest = name.slice(listed.length);
  return name.startsWith(listed) && /^[（(]|校区/.test(rest);
}

export function schoolTier(name) {
  if (!name) return "unknown";
  for (const s of S985) {
    if (matchesSchool(name, s)) return "985";
  }
  for (const s of S211_EXTRA) {
    if (matchesSchool(name, s)) return "211";
  }
  return "regular";
}

export function parseResumeSchool(rawText = "") {
  const section =
    rawText.match(/教育背景[\s\S]*?(?=自我评价|项目经历|实习经历|工作经历|技能|主要课程|$)/i)?.[0] ??
    rawText;
  const line = section
    .split("\n")
    .map((l) => l.trim())
    .find((l) => /大学|学院/.test(l));
  if (!line) return { name: "", tier: "unknown" };
  const m = line.match(/([\u4e00-\u9fa5（）()A-Za-z]{2,30}(?:大学|学院))/);
  const name = m?.[1]?.replace(/\t/g, "") ?? "";
  return { name, tier: schoolTier(name) };
}

export function parseJobSchoolRequirement(...parts) {
  const text = parts.filter(Boolean).join(" ");
  if (/985\s*\/\s*211|985.*211|211.*985|985及以上|985以上/.test(text)) return "985";
  if (/211及以上|211以上|211院校|211高校|211\s*\/\s*985/.test(text)) return "211";
  if (/双一流/.test(text)) return "211";
  if (/重点院校|重点高校|重点本科|985/.test(text)) return "985";
  return null;
}

export function isSchoolEligible(resumeTier, required) {
  if (!required) return true;
  if (resumeTier === "985") return true;
  if (required === "211" && resumeTier === "211") return true;
  if (required === "985") return resumeTier === "985";
  return false;
}
