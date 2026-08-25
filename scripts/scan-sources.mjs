#!/usr/bin/env node
/**
 * 从 offer星球 / 今日校招 API 抓取并初筛计算机相关校招
 */
import { readFile, writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const EARLIEST = "2026-08-10";

const INCLUDE = [
  "软件", "嵌入式", "开发", "计算机", "IT", "互联网", "半导体", "硬件",
  "自动化", "信息技术", "研发", "Linux", "C++", "Qt", "上位机", "科技",
  "通信", "电子", "智能", "机器人", "工控", "算法", "后端", "客户端",
  "驱动", "BSP", "物联网", "AI", "制造", "运控", "视觉",
];
const EXCLUDE = [
  "银行", "地产", "房地产", "纯销售", "销售管培", "行政", "财务", "会计",
  "主播", "艺人", "编导", "摄影", "直播运营", "商务拓展", "管培生",
];

function normDate(s) {
  if (!s) return "";
  return s.slice(0, 10);
}

function passesDate(d) {
  return d && d >= EARLIEST;
}

function textMatch(text) {
  const t = (text || "").toLowerCase();
  if (EXCLUDE.some((k) => t.includes(k.toLowerCase()))) return false;
  return INCLUDE.some((k) => t.includes(k.toLowerCase()));
}

function scoreEntry(e) {
  let score = 60;
  const blob = [
    e.company, e.title, e.positions, e.industry, e.workLocation, e.location,
  ].join(" ");
  const b = blob.toLowerCase();

  if (/嵌入式|linux|c\+\+|qt|上位机|驱动|soem|ethercat/i.test(blob)) score += 15;
  if (/软件.*开发|软件开发|后端|客户端|系统开发/i.test(blob)) score += 10;
  if (/测试开发|运维开发/i.test(blob)) score += 5;
  if (/深圳/.test(blob)) score += 8;
  if (/纯硬件|fpga.*硬件|电路设计/i.test(blob) && !/软件|嵌入式|开发/i.test(blob)) score -= 20;
  if (/销售|管培|行政/i.test(blob) && !/软件|开发|嵌入式/i.test(blob)) score -= 30;

  return Math.min(95, Math.max(0, score));
}

function isOfficialLink(url) {
  if (!url) return false;
  const u = url.toLowerCase();
  if (u.includes("mp.weixin.qq.com") && !u.includes("zhiye") && !u.includes("hotjob") && !u.includes("mokahr")) {
    return false;
  }
  return /zhiye\.com|hotjob\.cn|mokahr\.com|career\.|zhaopin\.com|51job|campus\.|jobs\.|zhaopin\.|feishu\.cn\/hire|w\.c\.|\.com\/campus/i.test(u);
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

function mapOffer(item, siteId) {
  const publishDate = normDate(item.recordTime || item.createTime);
  const positions = item.positions || "";
  const industry = item.industry || "";
  const blob = `${positions} ${industry} ${item.title || ""}`;
  if (!passesDate(publishDate) || !textMatch(blob)) return null;

  let directLink = item.referralMethod || "";
  if (!isOfficialLink(directLink)) {
    const m = (item.referralMethod || "").match(/https?:\/\/[^\s"'<>]+/);
    directLink = m ? m[0] : item.referralMethod;
  }

  const entry = {
    company: item.company,
    title: positions.split("、")[0] || item.title || "校招软件/嵌入式类",
    directLink: directLink.includes("zhiye") || directLink.includes("hotjob") || directLink.includes("mokahr") || directLink.includes("career") || directLink.includes("campus")
      ? directLink.split("?")[0].replace(/\/$/, "") || directLink
      : directLink,
    publishDate,
    sourceSiteId: siteId,
    sourceSiteName: "offer星球",
    sourceUrl: item.referralMethod || "https://offer.gfjianli.com/",
    location: item.workLocation || "",
    department: industry,
    positions,
    fullTitle: item.title,
  };
  entry.matchScore = scoreEntry(entry);
  if (entry.matchScore < 60) return null;
  return entry;
}

function mapHaha(item, siteId) {
  const publishDate = normDate(item.publish_date);
  const blob = `${item.industry || ""} ${item.title || ""} ${item.company_name || ""}`;
  if (!passesDate(publishDate) || !textMatch(blob)) return null;

  let directLink = item.apply_link || "";
  if (!directLink || directLink.includes("mp.weixin.qq.com")) {
    directLink = item.apply_link || item.original_link || "";
  }

  const entry = {
    company: item.company_name,
    title: item.title?.slice(0, 80) || "校招",
    directLink,
    publishDate,
    sourceSiteId: siteId,
    sourceSiteName: "今日校招",
    sourceUrl: item.original_link || item.apply_link || "https://www.hahazhao.com/",
    location: item.work_location || "",
    department: item.industry || "",
    recruitTarget: item.recruit_target,
  };
  entry.matchScore = scoreEntry(entry);
  if (entry.matchScore < 60) return null;
  return entry;
}

async function main() {
  const inbox = JSON.parse(await readFile(join(root, "data", "inbox.json"), "utf-8"));
  const outbox = JSON.parse(await readFile(join(root, "data", "outbox.json"), "utf-8"));
  const existing = new Set(outbox.jobs.map((j) => `${j.company}|${j.sourceSiteName}`));

  const offerSiteId = inbox.sites.find((s) => s.name === "offer星球")?.id;
  const hahaSiteId = inbox.sites.find((s) => s.name === "今日校招")?.id;

  const candidates = [];

  for (let p = 1; p <= 5; p++) {
    const list = await fetchOffer(p);
    if (!list.length) break;
    for (const item of list) {
      const m = mapOffer(item, offerSiteId);
      if (m && !existing.has(`${m.company}|offer星球`)) candidates.push(m);
    }
    const oldest = list[list.length - 1];
    if (normDate(oldest?.recordTime) < EARLIEST) break;
  }

  for (let p = 1; p <= 3; p++) {
    const list = await fetchHaha(p);
    if (!list.length) break;
    for (const item of list) {
      const m = mapHaha(item, hahaSiteId);
      if (m && !existing.has(`${m.company}|今日校招`)) candidates.push(m);
    }
    const oldest = list[list.length - 1];
    if (normDate(oldest?.publish_date) < EARLIEST) break;
  }

  candidates.sort((a, b) => b.matchScore - a.matchScore);
  const outPath = join(root, "data", "scan-candidates.json");
  await writeFile(outPath, JSON.stringify(candidates, null, 2));
  console.log(`Candidates: ${candidates.length}, top 15:`);
  for (const c of candidates.slice(0, 15)) {
    console.log(`${c.matchScore}\t${c.company}\t${c.location}\t${c.sourceSiteName}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
