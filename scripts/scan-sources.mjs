#!/usr/bin/env node
/**
 * Round 1：从收集网站 API 拉取发布时间在 [earliest, latest] 内的全部校招公告。
 * 不做关键词/textMatch 筛选——匹配留给二次解析读完整 JD 之后。
 */
import { readFile, writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { isSocialRecruitmentAnnouncement } from "./lib/campus-filter.mjs";
import { scoreLink } from "./lib/crawlable.mjs";
import { runPool } from "./lib/run-pool.mjs";
import {
  inPublishDateRange,
  normDate,
  readPublishDateRange,
} from "./lib/date-range.mjs";

const PAGE_BATCH = 6;

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/** 任可跟进 http(s) 链接即可（含微信文章，二次解析再跟到官网） */
function pickLink(...urls) {
  for (const u of urls) {
    const s = (u ?? "").trim();
    if (/^https?:\/\//i.test(s)) return s;
  }
  return null;
}

async function fetchOffer(page) {
  const url = `https://api.gfjianli.com/api/c/resume/campusRecruitment?pageNum=${page}&pageSize=100`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  const json = await res.json();
  return json.data?.list || [];
}

async function fetchHaha(page) {
  const url = `https://hahazhao.com/v1/recruitment/?page=${page}&page_size=100`;
  const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" } });
  const json = await res.json();
  return json.results || [];
}

function mapOffer(item, siteId, earliest, latest) {
  const publishDate = normDate(item.recordTime || item.createTime);
  if (!inPublishDateRange(publishDate, earliest, latest)) return null;

  const directLink = pickLink(item.referralMethod, item.link, item.url);
  if (!directLink) return null;

  const positions = item.positions || "";
  if (isSocialRecruitmentAnnouncement(`${item.title} ${positions}`)) return null;

  return {
    company: (item.company || "").trim(),
    title: (item.title || positions.split("、")[0] || "校招").slice(0, 120),
    directLink,
    portalLink: directLink,
    publishDate,
    sourceSiteId: siteId,
    sourceSiteName: "offer星球",
    sourceUrl: item.referralMethod || directLink,
    location: item.workLocation || "",
    department: item.industry || "",
    positions,
    matchScore: 0,
    matchAnalysis: "待二次解析：进入官网读取全部 JD 后匹配",
  };
}

function mapHaha(item, siteId, earliest, latest) {
  const publishDate = normDate(item.publish_date);
  if (!inPublishDateRange(publishDate, earliest, latest)) return null;

  const directLink = pickLink(item.apply_link, item.original_link);
  if (!directLink) return null;
  if (isSocialRecruitmentAnnouncement(`${item.title} ${item.positions || ""}`)) return null;

  return {
    company: (item.company_name || "").replace(/\/.*$/, "").trim(),
    title: (item.title || "校招").slice(0, 120),
    directLink,
    portalLink: directLink,
    publishDate,
    sourceSiteId: siteId,
    sourceSiteName: "今日校招",
    sourceUrl: item.original_link || directLink,
    location: item.work_location || "",
    department: item.industry || "",
    matchScore: 0,
    matchAnalysis: "待二次解析：进入官网读取全部 JD 后匹配",
  };
}

function companyKey(name) {
  return (name || "").replace(/\s+/g, "").slice(0, 8);
}

/** 同一公司保留链接质量更高的一条（官网 > 微信） */
function upsertCandidate(map, candidate) {
  const key = companyKey(candidate.company);
  const prev = map.get(key);
  if (!prev) {
    map.set(key, candidate);
    return;
  }
  const prevScore = scoreLink(prev.portalLink ?? prev.directLink);
  const nextScore = scoreLink(candidate.portalLink ?? candidate.directLink);
  if (nextScore > prevScore) {
    map.set(key, candidate);
    return;
  }
  if (nextScore === prevScore && candidate.publishDate > prev.publishDate) {
    map.set(key, candidate);
  }
}

function itemDate(item) {
  return normDate(item.recordTime || item.createTime || item.publish_date);
}

async function crawlSource(label, fetchFn, mapFn, siteId, earliest, latest, byCompany) {
  let page = 1;
  while (page <= 80) {
    const pages = [];
    for (let i = 0; i < PAGE_BATCH && page + i <= 80; i++) pages.push(page + i);
    const batches = await runPool(pages, PAGE_BATCH, (p) => fetchFn(p));
    let stop = false;
    for (let i = 0; i < batches.length; i++) {
      const list = batches[i];
      if (!list?.length) {
        stop = true;
        break;
      }
      let pageInRange = 0;
      let hasNewEnough = false;
      for (const item of list) {
        const d = itemDate(item);
        if (d && d >= earliest) hasNewEnough = true;
        if (!inPublishDateRange(d, earliest, latest)) continue;
        pageInRange++;
        const m = mapFn(item, siteId, earliest, latest);
        if (!m?.company) continue;
        upsertCandidate(byCompany, m);
      }
      if (!hasNewEnough) {
        stop = true;
        break;
      }
    }
    if (stop) break;
    page += pages.length;
  }
  console.log(`${label} 完成，当前 ${byCompany.size} 家`);
}

async function main() {
  const inbox = JSON.parse(await readFile(join(root, "data", "inbox.json"), "utf-8"));
  const { earliest, latest } = readPublishDateRange(inbox);

  if (!latest) {
    console.error("缺少 latestPublishDate，请在 Inbox 设置最晚发布时间");
    process.exit(1);
  }

  const offerSiteId = inbox.sites.find((s) => s.name === "offer星球")?.id ?? "";
  const hahaSiteId = inbox.sites.find((s) => s.name === "今日校招")?.id ?? "";

  console.log(`Round 1：仅日期区间过滤，不做 textMatch`);
  console.log(`日期区间：${earliest} ~ ${latest}`);

  const byCompany = new Map();

  await Promise.all([
    crawlSource("offer星球", fetchOffer, mapOffer, offerSiteId, earliest, latest, byCompany),
    crawlSource("今日校招", fetchHaha, mapHaha, hahaSiteId, earliest, latest, byCompany),
  ]);

  const candidates = [...byCompany.values()];
  candidates.sort((a, b) => b.publishDate.localeCompare(a.publishDate));
  await writeFile(join(root, "data", "scan-candidates.json"), JSON.stringify(candidates, null, 2));

  console.log(`Candidates: ${candidates.length}（${earliest} ~ ${latest}，待进官网读 JD）`);
  for (const c of candidates.slice(0, 15)) {
    console.log(`${c.publishDate}\t${c.company}\t${c.title.slice(0, 36)}`);
  }
  if (candidates.length > 15) console.log(`… 另有 ${candidates.length - 15} 条`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
