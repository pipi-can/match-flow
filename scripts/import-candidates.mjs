#!/usr/bin/env node
/** 将 scan-candidates 中全部新条目写入 outbox（不做关键词筛选） */
import { readFile, writeFile } from "fs/promises";

const candidates = JSON.parse(await readFile("data/scan-candidates.json", "utf8"));
const outbox = JSON.parse(await readFile("data/outbox.json", "utf8"));

function companyKey(name) {
  return (name || "").replace(/\s+/g, "").slice(0, 8);
}

const existing = new Set(outbox.jobs.map((j) => companyKey(j.company)));
const added = [];

for (const c of candidates) {
  const key = companyKey(c.company);
  if (existing.has(key)) continue;
  existing.add(key);

  outbox.jobs.push({
    company: c.company,
    title: c.title.slice(0, 120),
    directLink: c.directLink,
    portalLink: c.portalLink ?? c.directLink,
    publishDate: c.publishDate,
    matchScore: c.matchScore ?? 0,
    matchAnalysis: c.matchAnalysis ?? "待二次解析：进入官网读取全部 JD 后匹配",
    sourceSiteId: c.sourceSiteId,
    sourceSiteName: c.sourceSiteName,
    sourceUrl: c.sourceUrl,
    location: c.location || "",
    department: c.department || c.positions || "",
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    status: "new",
  });
  added.push(c.company);
}

outbox.updatedAt = new Date().toISOString();
await writeFile("data/outbox.json", JSON.stringify(outbox, null, 2));

console.log(`Imported ${added.length} new / ${candidates.length} candidates`);
console.log(`Outbox total: ${outbox.jobs.length}`);
if (added.length) {
  console.log("Sample:", added.slice(0, 10).join("、"));
}
