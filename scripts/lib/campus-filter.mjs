/**
 * 校招 / 社招区分：本工具只为校招服务，社招岗位一律排除。
 */

const SOCIAL_TITLE = /社会招聘|社招|\[社会招聘\]|经验(?:人才|人士)招聘|非应届|在职.*招聘/;
const CAMPUS_TITLE =
  /20\d{2}届|2[0-9]届|应届|校招|校园招聘|graduate|campus|暑期实习|日常实习|实习生(?:招募|招聘)?|\(实习\)|（实习）|-C\)|管培/i;
const SOCIAL_EXPERIENCE =
  /(?:\d+|一|二|两|三|四|五|六|七|八|九|十|若干)+年(?:及)?以上(?:相关)?(?:工作)?经验|工作经验(?:满|达|≥|不少于)(?:\d+|一|二|两|三|四|五|六|七|八|九|十)+年|(?:资深|高级)(?!.*(?:实习|校招|27届|26届|应届))/;

/** 北森 categoryId：1=社招，2=校招，3=实习 */
const ZHIYE_CAMPUS_CATEGORIES = new Set(["2", "3"]);

export function isSocialRecruitmentAnnouncement(text) {
  const t = text ?? "";
  if (SOCIAL_TITLE.test(t)) return true;
  if (/社会招聘/.test(t) && !/校招|校园招聘|27届|26届|应届/.test(t)) return true;
  return false;
}

export function isCampusJob(job) {
  const title = job.title ?? "";
  const duty = job.duty ?? "";
  const require = job.require ?? "";
  const blob = `${title} ${duty} ${require}`;
  const link = job.directLink ?? "";

  if (/(\/social\/|social\/jobs|社会招聘)/i.test(link)) return false;
  if (SOCIAL_TITLE.test(title)) return false;

  const cat = String(job.categoryId ?? "");
  if (cat === "1") return false;
  if (cat && ZHIYE_CAMPUS_CATEGORIES.has(cat)) return !SOCIAL_EXPERIENCE.test(blob);
  if (cat && cat !== "2" && cat !== "3" && /^\d+$/.test(cat) && Number(cat) > 10) return false;

  if (CAMPUS_TITLE.test(title) || CAMPUS_TITLE.test(blob)) {
    return !SOCIAL_EXPERIENCE.test(require || blob);
  }

  if (SOCIAL_EXPERIENCE.test(require || blob)) return false;
  if (/^高级/.test(title.trim()) && !CAMPUS_TITLE.test(blob)) return false;

  return true;
}

export function filterCampusJobs(jobs) {
  return (jobs ?? []).filter(isCampusJob);
}
