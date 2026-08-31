export function normDate(s) {
  if (!s) return "";
  return String(s).slice(0, 10);
}

/** 发布日期是否在 [earliest, latest] 闭区间内（latest 为空则不限制上限） */
export function inPublishDateRange(publishDate, earliest, latest) {
  const d = normDate(publishDate);
  if (!d || !earliest) return false;
  if (d < earliest) return false;
  if (latest && d > latest) return false;
  return true;
}

export function readPublishDateRange(inbox) {
  return {
    earliest: normDate(inbox.earliestPublishDate) || "2026-08-01",
    latest: normDate(inbox.latestPublishDate) || "",
  };
}
