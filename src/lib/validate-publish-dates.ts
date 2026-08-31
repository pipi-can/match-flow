function normDate(s: string) {
  if (!s) return "";
  return s.slice(0, 10);
}

export function validatePublishDateRange(
  earliestPublishDate: string,
  latestPublishDate: string,
): { ok: true } | { ok: false; error: string } {
  if (!earliestPublishDate) {
    return { ok: false, error: "earliest" };
  }
  if (!latestPublishDate) {
    return { ok: false, error: "latest" };
  }
  const earliest = normDate(earliestPublishDate);
  const latest = normDate(latestPublishDate);
  if (latest < earliest) {
    return { ok: false, error: "date_range" };
  }
  return { ok: true };
}
