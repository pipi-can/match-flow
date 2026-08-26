#!/usr/bin/env node
/**
 * 从 offer星球 / 今日校招 API 抓取，按 inbox 简历与 targetRoles 动态筛选
 */
import { readFile, writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import {
  parseResumeEducation,
  parseJobRequiredEducation,
  isEducationEligible,
} from "./lib/education.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const EXCLUDE = [
  "银行", "地产", "房地产", "纯销售", "销售管培", "行政", "财务", "会计",
  "主播", "艺人", "编导", "直播运营", "商务拓展", "管培生",
];

/** 从 inbox 提取筛选关键词与加分规则 */
function buildMatchProfile(inbox) {
  const target = inbox.resume?.targetRoles ?? "";
  const raw = inbox.resume?.rawText ?? "";
  const notes = inbox.resume?.notes ?? "";
  const corpus = `${target} ${notes} ${raw}`;

  const targetTokens = target
    .split(/[/、,，|；;\n]+/)
    .map((s) => s.replace(/^意向岗位[：:]\s*/, "").trim())
    .filter((s) => s.length >= 2);

  const domainLexicon = {
    image: [
      "图像", "影像", "iq", "相机", "camera", "isp", "画质", "视觉", "光学", "成像",
      "sensor", "模组", "摄像头", "imatest", "评测", "图卡", "色彩", "镜头", "cmos",
      "ffmpeg", "视频", "多媒体", "显示", "机器视觉", "图像处理", "计算机视觉",
    ],
    embedded: [
      "嵌入式", "linux", "c++", "qt", "ethercat", "驱动", "上位机", "soem", "工控",
      "bsp", "固件", "mcu", "rtos",
    ],
    software: [
      "软件开发", "后端", "客户端", "java", "go", "python", "测试开发", "运维开发",
    ],
  };

  const domainScores = Object.fromEntries(
    Object.entries(domainLexicon).map(([k, words]) => [
      k,
      words.reduce((n, w) => n + (corpus.toLowerCase().includes(w) ? 1 : 0), 0),
    ])
  );

  const primary =
    Object.entries(domainScores).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "software";

  const include = new Set([
    ...targetTokens,
    ...domainLexicon[primary],
    "研发", "科技", "电子", "半导体", "硬件", "测试", "算法",
  ]);

  if (primary !== "embedded") {
    for (const w of domainLexicon.embedded) include.delete(w);
  }
  if (primary !== "image") {
    for (const w of ["嵌入式", "驱动", "bsp"]) include.delete(w);
  }

  const boostPatterns =
    primary === "image"
      ? [/图像|影像|iq|相机|camera|isp|画质|视觉|光学|成像|sensor|模组|摄像头|评测|色彩|镜头|机器视觉|多媒体|显示/i]
      : primary === "embedded"
        ? [/嵌入式|linux|c\+\+|qt|上位机|驱动|ethercat|工控|固件|bsp/i]
        : [/软件开发|后端|客户端|测试开发|算法/i];

  const locationBoost = /深圳|苏州/.test(notes + corpus) ? /深圳|苏州/ : null;

  return {
    primary,
    include: [...include],
    boostPatterns,
    locationBoost,
    targetTokens,
    corpusPreview: corpus.slice(0, 80),
    resumeEducation: parseResumeEducation(raw, notes),
  };
}

function passesEducation(blob, profile) {
  const required = parseJobRequiredEducation(blob);
  return isEducationEligible(profile.resumeEducation, required);
}

function normDate(s) {
  if (!s) return "";
  return s.slice(0, 10);
}

/** 运动相机/影像硬件公司：公告标题常不含「图像/测试」，但岗位方向高度相关 */
const IMAGING_COMPANIES =
  /影石|insta360|arashi|gopro|大疆|dji|萤石|reolink|睿联|安克.*影像|运动相机|全景相机/i;

function textMatch(blob, profile) {
  const t = blob.toLowerCase();
  if (EXCLUDE.some((k) => t.includes(k.toLowerCase()))) return false;
  if (IMAGING_COMPANIES.test(blob)) return true;
  return profile.include.some((k) => t.includes(k.toLowerCase()));
}

function scoreEntry(entry, profile) {
  const blob = [
    entry.company, entry.title, entry.positions, entry.industry,
    entry.workLocation, entry.location,
  ].join(" ");

  let score = 55;
  for (const re of profile.boostPatterns) {
    if (re.test(blob)) score += 18;
  }
  for (const tok of profile.targetTokens) {
    if (tok.length >= 2 && blob.includes(tok)) score += 12;
  }
  if (profile.locationBoost && profile.locationBoost.test(blob)) score += 8;

  if (/销售|管培|行政/.test(blob) && !/研发|测试|软件|图像|嵌入式|算法/.test(blob)) {
    score -= 30;
  }

  return Math.min(95, Math.max(0, score));
}

function isOfficialLink(url) {
  if (!url) return false;
  const u = url.toLowerCase();
  if (u.includes("mp.weixin.qq.com") && !/zhiye|hotjob|mokahr|career|campus|zhaopin/.test(u)) {
    return false;
  }
  return /zhiye\.com|hotjob\.cn|mokahr\.com|career\.|zhaopin\.com|51job|campus\.|jobs\.|\/jobs(?:\/|$)|join\.|hr\.|go\.|talent\.|jobs\.feishu\.cn|feishu\.cn\/hire|insta360\.com|\.com\/campus/i.test(
    u,
  );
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

function mapOffer(item, siteId, earliest, profile) {
  const publishDate = normDate(item.recordTime || item.createTime);
  const positions = item.positions || "";
  const industry = item.industry || "";
  const blob = `${positions} ${industry} ${item.title || ""} ${item.workLocation || ""}`;
  if (publishDate < earliest || !textMatch(blob, profile) || !passesEducation(blob, profile)) return null;

  const directLink = item.referralMethod || "";
  if (!isOfficialLink(directLink)) return null;

  const entry = {
    company: item.company,
    title: positions.split("、")[0] || item.title || "校招",
    directLink,
    publishDate,
    sourceSiteId: siteId,
    sourceSiteName: "offer星球",
    sourceUrl: item.referralMethod || "https://offer.gfjianli.com/",
    location: item.workLocation || "",
    department: industry,
    positions,
  };
  entry.matchScore = scoreEntry(entry, profile);
  return entry.matchScore >= 60 ? entry : null;
}

function mapHaha(item, siteId, earliest, profile) {
  const publishDate = normDate(item.publish_date);
  const blob = `${item.industry || ""} ${item.title || ""} ${item.work_location || ""} ${item.company_name || ""}`;
  if (publishDate < earliest || !textMatch(blob, profile) || !passesEducation(blob, profile)) return null;

  const directLink = item.apply_link || "";
  if (!isOfficialLink(directLink)) return null;

  const entry = {
    company: item.company_name.replace(/\/.*$/, "").trim(),
    title: (item.title || "校招").slice(0, 80),
    directLink,
    publishDate,
    sourceSiteId: siteId,
    sourceSiteName: "今日校招",
    sourceUrl: item.original_link || directLink,
    location: item.work_location || "",
    department: item.industry || "",
  };
  entry.matchScore = scoreEntry(entry, profile);
  return entry.matchScore >= 60 ? entry : null;
}

async function main() {
  const inbox = JSON.parse(await readFile(join(root, "data", "inbox.json"), "utf-8"));
  const outbox = JSON.parse(await readFile(join(root, "data", "outbox.json"), "utf-8"));
  const earliest = inbox.earliestPublishDate || "2026-08-01";
  const profile = buildMatchProfile(inbox);
  const existing = new Set(outbox.jobs.map((j) => j.company));

  const offerSiteId = inbox.sites.find((s) => s.name === "offer星球")?.id;
  const hahaSiteId = inbox.sites.find((s) => s.name === "今日校招")?.id;

  console.log(`Profile: ${profile.primary} | target: ${profile.targetTokens.join(", ")}`);
  console.log(`Resume education level: ${profile.resumeEducation || "unknown"}`);
  console.log(`Earliest: ${earliest}`);

  const candidates = [];
  const seen = new Set();

  for (let p = 1; p <= 20; p++) {
    const list = await fetchOffer(p);
    if (!list.length) break;
    let stop = false;
    for (const item of list) {
      if (normDate(item.recordTime) < earliest) { stop = true; continue; }
      const m = mapOffer(item, offerSiteId, earliest, profile);
      if (m && !seen.has(m.company) && !existing.has(m.company)) {
        seen.add(m.company);
        candidates.push(m);
      }
    }
    if (stop) break;
  }

  for (let p = 1; p <= 20; p++) {
    const list = await fetchHaha(p);
    if (!list.length) break;
    let stop = false;
    for (const item of list) {
      if (normDate(item.publish_date) < earliest) { stop = true; continue; }
      const m = mapHaha(item, hahaSiteId, earliest, profile);
      if (m && !seen.has(m.company) && !existing.has(m.company)) {
        seen.add(m.company);
        candidates.push(m);
      }
    }
    if (stop) break;
  }

  candidates.sort((a, b) => b.matchScore - a.matchScore);
  await writeFile(join(root, "data", "scan-candidates.json"), JSON.stringify(candidates, null, 2));
  console.log(`Candidates: ${candidates.length}`);
  for (const c of candidates.slice(0, 20)) {
    console.log(`${c.matchScore}\t${c.company}\t${c.title.slice(0, 40)}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
