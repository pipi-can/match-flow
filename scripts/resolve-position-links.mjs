#!/usr/bin/env node
/**
 * 二次解析：进入网申系统拉取具体岗位 JD，与 inbox 简历比对，更新 outbox 岗位直链。
 */
import { readFile, writeFile } from "fs/promises";
import { createDecipheriv } from "crypto";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import {
  parseResumeEducation,
  parseJobRequiredEducation,
  isEducationEligible,
  jobEducationReason,
} from "./lib/education.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const EXCLUDE_TITLE = /纯销售|销售管培|行政|财务|会计|主播|艺人|编导|直播运营|商务拓展/;

/** 从 inbox 提取匹配画像（与 scan-sources 保持一致） */
function buildMatchProfile(inbox) {
  const target = inbox.resume?.targetRoles ?? "";
  const raw = inbox.resume?.rawText ?? "";
  const notes = inbox.resume?.notes ?? "";
  const corpus = `${target} ${notes} ${raw}`.toLowerCase();

  const targetTokens = target
    .split(/[/、,，|；;\n]+/)
    .map((s) => s.replace(/^意向岗位[：:]\s*/, "").trim())
    .filter((s) => s.length >= 2);

  const resumeKeywords = [
    "imatest", "isp", "cmos", "camera", "iq", "画质", "sensor", "模组", "图卡",
    "色彩", "解析力", "信噪比", "客观", "主观", "评测", "测试", "光学", "成像",
    "rk3576", "adb", "固件", "低照度", "shading", "白平衡", "ffmpeg",
  ].filter((k) => corpus.includes(k));

  return { targetTokens, resumeKeywords, corpus, resumeEducation: parseResumeEducation(raw, notes) };
}

function jobRequiredLevel(job) {
  return parseJobRequiredEducation(job.title, job.duty, job.require, job.education);
}

function passesEducation(job, profile) {
  return isEducationEligible(profile.resumeEducation, jobRequiredLevel(job));
}

function classifyLink(url) {
  const u = url.toLowerCase();
  if (
    /niuqizp\.com\/job-|campus-recruitment\/[^/]+\/\d+\?jobid=|\/job\/[a-z0-9_-]+|campus-recruitment\/[^/]+\/\d+\/job\/|\/jobs\/\d|jobid=|positionid=|position\/\d|campus_apply\/[^/]+\/\d+|\/recruit\/position\/|detail\?jobadid=/i.test(
      u,
    )
  ) {
    return "position";
  }
  return "portal";
}

/** 对单条 JD 打分 */
function scorePosition(job, profile) {
  const title = job.title ?? "";
  const duty = job.duty ?? "";
  const require = job.require ?? "";
  const blob = `${title} ${duty} ${require}`;

  if (EXCLUDE_TITLE.test(title)) return -1;
  if (!passesEducation({ title, duty, require }, profile)) return -1;

  let score = 45;

  const titleBoost = [
    [/camera.*测试|测试.*camera|影像.*测试|图像.*测试|iq|画质.*测试|光学.*测试/i, 28],
    [/camera|影像|图像|画质|光学|isp|sensor|模组/i, 15],
    [/测试工程师|测试开发|质量工程师|评测/i, 18],
    [/算法工程师|算法开发/i, -15],
    [/产品经理|运营/i, -20],
    [/实习/i, -6],
  ];
  for (const [re, delta] of titleBoost) {
    if (re.test(title)) score += delta;
  }

  for (const tok of profile.targetTokens) {
    if (tok.length >= 2 && blob.includes(tok)) score += 10;
  }
  for (const kw of profile.resumeKeywords) {
    if (blob.toLowerCase().includes(kw)) score += 4;
  }

  if (/imatest|图卡|客观.*主观|主观.*客观|iso 12233/i.test(blob)) score += 12;
  if (/isp|sensor.*增益|低照度|信噪比|解析力|色彩还原/i.test(blob)) score += 8;

  return Math.min(98, Math.max(0, score));
}

function buildAnalysis(job, profile, score) {
  const blob = `${job.title} ${job.duty ?? ""} ${job.require ?? ""}`;
  const hits = [];
  for (const kw of ["Imatest", "ISP", "CMOS", "Camera", "IQ", "画质", "测试", "评测", "图卡", "Sensor", "光学"]) {
    if (blob.toLowerCase().includes(kw.toLowerCase())) hits.push(kw);
  }
  for (const tok of profile.targetTokens) {
    if (blob.includes(tok) && !hits.includes(tok)) hits.push(tok);
  }

  const dutyBrief = (job.duty ?? "").replace(/\r\n/g, " ").slice(0, 120);
  const hitText = hits.length ? `JD 命中：${hits.slice(0, 6).join("、")}。` : "";
  return `二次解析（${score}%）：${job.title}。${hitText}${dutyBrief ? `职责摘要：${dutyBrief}…` : ""}`;
}

async function fetchZhiyeJobs(host, opts = {}) {
  const { categoryId = "", keyword = "", pageSize = 50 } = opts;
  const all = [];
  let total = null;
  for (let page = 1; page <= 30; page++) {
    const res = await fetch(`https://${host}/api/Jobad/GetJobAdPageList`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
      body: JSON.stringify({
        PageIndex: page,
        PageSize: pageSize,
        CategoryId: categoryId,
        KeyWord: keyword,
        LocationId: "",
        JobAdType: 1,
      }),
    });
    const text = await res.text();
    if (!text.startsWith("{")) break;
    const json = JSON.parse(text);
    const batch = json.Data ?? [];
    if (!batch.length) break;
    if (typeof json.Count === "number") total = json.Count;
    for (const j of batch) {
      if (j.Status != null && j.Status !== 1) continue;
      all.push({
        id: j.Id,
        jobAdId: j.JobAdId,
        categoryId: j.CategoryId ?? "1",
        title: j.JobAdName ?? "",
        duty: j.Duty ?? "",
        require: j.Require ?? "",
        education: j.Degree ?? "",
      });
    }
    if (total != null && all.length >= total) break;
    if (batch.length < pageSize) break;
  }
  return all;
}

function zhiyeJobUrl(portalLink, job) {
  const u = new URL(portalLink.startsWith("http") ? portalLink : `https://${portalLink}`);
  const base = `${u.protocol}//${u.host}`;
  const jobKey = typeof job === "string" ? job : job.id;
  if (/\/custom\/campus/i.test(u.pathname)) {
    return `${base}/custom/campus/detail?jobAdId=${encodeURIComponent(jobKey)}`;
  }
  const categoryId = typeof job === "string" ? "1" : job.categoryId;
  const segment = categoryId === "3" ? "intern" : "campus";
  return `${base}/${segment}/detail?jobAdId=${encodeURIComponent(jobKey)}`;
}

function mokaJobUrl(orgId, siteId, jobId) {
  return `https://app.mokahr.com/campus-recruitment/${orgId}/${siteId}?jobId=${jobId}#/job/${jobId}`;
}

function normalizeMokaDirectLink(link) {
  const legacy = link.match(
    /^(https:\/\/app\.mokahr\.com\/campus-recruitment\/([^/]+)\/(\d+))\/job\/([0-9a-f-]+)/i,
  );
  if (legacy) return mokaJobUrl(legacy[2], legacy[3], legacy[4]);

  const bare = link.match(
    /https:\/\/app\.mokahr\.com\/campus-recruitment\/([^/]+)\/(\d+)\?jobId=([0-9a-f-]+)/i,
  );
  if (bare && !/#\/job\//i.test(link)) return mokaJobUrl(bare[1], bare[2], bare[3]);
  return link;
}

function parseZhiyeJobRef(url) {
  const m = url.match(/jobAdId=([^&]+)/i);
  if (!m) return null;
  const raw = decodeURIComponent(m[1]);
  if (/^[0-9a-f-]{36}$/i.test(raw)) return { kind: "uuid", id: raw };
  if (/^\d+$/.test(raw)) return { kind: "numeric", id: Number(raw) };
  return null;
}

function parseMokaJobId(url) {
  const m = url.match(/[?&]jobId=([0-9a-f-]+)/i) || url.match(/\/job\/([0-9a-f-]+)/i);
  return m?.[1] ?? null;
}

function pickBest(positions, profile, minScore = 55) {
  let best = null;
  for (const p of positions) {
    if (!passesEducation(p, profile)) continue;
    const score = scorePosition(p, profile);
    if (score < minScore) continue;
    if (!best || score > best.score) {
      best = { ...p, score };
    }
  }
  return best;
}

const ZHIYE_HOSTS = new Set(["transsion.zhiye.com", "dearsamsung.zhiye.com", "yongxinbj.zhiye.com", "goertek.zhiye.com"]);

async function resolveZhiye(portalLink, profile) {
  let host;
  try {
    host = new URL(portalLink.startsWith("http") ? portalLink : `https://${portalLink}`).host;
  } catch {
    return null;
  }
  if (!ZHIYE_HOSTS.has(host)) return null;

  const positions = await fetchZhiyeJobs(host);
  if (!positions.length) return null;

  const best = pickBest(positions, profile);
  if (!best) return null;

  return {
    title: best.title,
    directLink: zhiyeJobUrl(portalLink, best),
    matchScore: best.score,
    matchAnalysis: buildAnalysis(best, profile, best.score),
  };
}

/** Moka jobs/v2 AES-CBC 解密（IV 固定，key 为 necromancer 字符串） */
const MOKA_AES_IV = Buffer.from("de7c21ed8d6f50fe", "utf8");

function decryptMokaEnvelope(envelope) {
  if (!envelope?.necromancer || typeof envelope.data !== "string") return envelope;
  const key = Buffer.from(envelope.necromancer, "utf8");
  const ciphertext = Buffer.from(envelope.data, "base64");
  const dec = createDecipheriv("aes-128-cbc", key, MOKA_AES_IV);
  const plaintext = Buffer.concat([dec.update(ciphertext), dec.final()]);
  return JSON.parse(plaintext.toString("utf8"));
}

function unwrapMoka(envelope) {
  let current = envelope;
  for (let i = 0; i < 3; i++) {
    if (current?.necromancer && typeof current?.data === "string") {
      current = decryptMokaEnvelope(current);
      continue;
    }
    if (current?.code && current.code !== 0) return null;
    if (current?.data?.jobs) return current.data;
    if (current?.jobs) return current;
    break;
  }
  return null;
}

function stripHtml(html) {
  if (!html) return "";
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

async function fetchMokaJobs(orgId, siteId) {
  const jobs = [];
  let offset = 0;
  for (let page = 0; page < 20; page++) {
    const res = await fetch("https://app.mokahr.com/api/outer/ats-apply/website/jobs/v2", {
      method: "POST",
      headers: {
        "Content-Type": "application/json;charset=UTF-8",
        Origin: "https://app.mokahr.com",
        Referer: `https://app.mokahr.com/campus-recruitment/${orgId}/${siteId}`,
        "User-Agent": "Mozilla/5.0",
      },
      body: JSON.stringify({
        orgId,
        siteId,
        limit: 50,
        offset,
        needStat: true,
        site: "campus",
        locale: "zh-CN",
      }),
    });
    const envelope = await res.json();
    const payload = unwrapMoka(envelope);
    if (!payload) break;
    const batch = payload.jobs ?? [];
    if (!batch.length) break;
    for (const j of batch) {
      if (j.status && j.status !== "open") continue;
      jobs.push({
        id: j.id,
        title: j.title ?? "",
        duty: stripHtml(j.jobDescription ?? ""),
        require: "",
        education: j.education ?? "",
      });
    }
    offset += batch.length;
    const total = payload.jobStats?.total;
    if (typeof total === "number" && offset >= total) break;
    if (batch.length < 50) break;
  }
  return jobs;
}

/** Moka：su 短链 → orgId/siteId，jobs/v2 解密后匹配 */
async function resolveMokahr(portalLink, profile) {
  if (!/mokahr\.com/i.test(portalLink)) return null;

  const suMatch = portalLink.match(/\/su\/([A-Za-z0-9]+)/);
  if (!suMatch) return null;

  const orgMap = {
    uavwfp: { orgId: "sunnyoptical", siteId: 45602 },
    R0nxd: { orgId: "smartsenstech", siteId: 56488 },
  };
  const mapped = orgMap[suMatch[1]];
  if (!mapped) return null;

  const jobs = await fetchMokaJobs(mapped.orgId, mapped.siteId);
  if (!jobs.length) return null;

  const best = pickBest(jobs, profile);
  if (!best) return null;

  const base = `https://app.mokahr.com/campus-recruitment/${mapped.orgId}/${mapped.siteId}`;
  return {
    title: best.title,
    directLink: mokaJobUrl(mapped.orgId, mapped.siteId, best.id),
    matchScore: best.score,
    matchAnalysis: buildAnalysis(best, profile, best.score),
  };
}

const ZHIYE_DETAIL_FIELDS = encodeURIComponent('["jobAdName"]');

async function isZhiyeDetailAvailable(host, uuid, categoryId) {
  const url =
    `https://${host}/api/JobAd/GetJobAdInfo?jobAdId=${encodeURIComponent(uuid)}` +
    `&category=${categoryId}&displayFields=${ZHIYE_DETAIL_FIELDS}`;
  const res = await fetch(url, {
    headers: {
      Referer: `https://${host}/campus/detail`,
      "User-Agent": "Mozilla/5.0",
    },
  });
  const text = await res.text();
  if (!text.startsWith("{")) return false;
  const json = JSON.parse(text);
  return json.Code === 200 && Boolean(json.Data?.JobAdName);
}

async function isZhiyeJobStillOpen(portalLink, directLink) {
  const ref = parseZhiyeJobRef(directLink);
  if (!ref) return false;
  if (ref.kind === "numeric") return false;

  let host;
  try {
    host = new URL(portalLink.startsWith("http") ? portalLink : `https://${portalLink}`).host;
  } catch {
    return false;
  }
  if (!ZHIYE_HOSTS.has(host)) return false;

  for (const categoryId of ["1", "2", "3"]) {
    if (await isZhiyeDetailAvailable(host, ref.id, categoryId)) return true;
  }
  return false;
}

async function isMokaJobStillOpen(portalLink, directLink) {
  if (/\/campus-recruitment\/[^/]+\/\d+\/job\//i.test(directLink)) return false;
  const jobId = parseMokaJobId(directLink);
  if (!jobId) return false;
  const suMatch = portalLink.match(/\/su\/([A-Za-z0-9]+)/);
  if (!suMatch) return false;
  const orgMap = {
    uavwfp: { orgId: "sunnyoptical", siteId: 45602 },
    R0nxd: { orgId: "smartsenstech", siteId: 56488 },
  };
  const mapped = orgMap[suMatch[1]];
  if (!mapped) return false;
  const jobs = await fetchMokaJobs(mapped.orgId, mapped.siteId);
  return jobs.some((j) => j.id === jobId);
}

async function isPositionLinkValid(job) {
  const link = job.directLink;
  const portal = job.portalLink ?? job.directLink;
  if (/\.zhiye\.com/i.test(link)) return isZhiyeJobStillOpen(portal, link);
  if (/mokahr\.com/i.test(link)) return isMokaJobStillOpen(portal, link);
  return true;
}

async function resolveJob(job, profile) {
  const portalLink = job.portalLink ?? job.directLink;
  if (/mokahr\.com/i.test(job.directLink)) {
    job = { ...job, directLink: normalizeMokaDirectLink(job.directLink) };
  }

  if (classifyLink(job.directLink) === "position") {
    const pos = { title: job.title, duty: job.matchAnalysis, require: "" };
    const valid = await isPositionLinkValid(job);
    if (valid && passesEducation(pos, profile)) return job;
    if (!job.portalLink) return null;
    job = { ...job, directLink: job.portalLink };
  }

  let result = null;

  if (/\.zhiye\.com/i.test(portalLink)) {
    result = await resolveZhiye(portalLink, profile);
  } else if (/mokahr\.com/i.test(portalLink)) {
    result = await resolveMokahr(portalLink, profile);
  }

  if (!result) {
    const baseAnalysis = job.matchAnalysis.replace(/\s*【二次解析】.*$/, "");
    return {
      ...job,
      portalLink,
      matchAnalysis: `${baseAnalysis} 【二次解析】暂未从网申系统匹配到具体岗位，请进校招入口搜索「${job.title.replace(/（.*?）|\(.*?\)|2027.*|校招.*/g, "").trim()}」。`,
    };
  }

  return {
    ...job,
    portalLink,
    title: result.title,
    directLink: result.directLink,
    matchScore: result.matchScore,
    matchAnalysis: result.matchAnalysis,
  };
}

async function main() {
  const inbox = JSON.parse(await readFile(join(root, "data", "inbox.json"), "utf-8"));
  const outbox = JSON.parse(await readFile(join(root, "data", "outbox.json"), "utf-8"));
  const profile = buildMatchProfile(inbox);

  console.log(`二次解析：${outbox.jobs.length} 条，目标：${profile.targetTokens.join(" / ")}`);
  console.log(`简历最高学历：${profile.resumeEducation || "未识别（按本科以下岗位过滤硕士+）"}`);

  const updated = [];
  let resolvedCount = 0;
  let droppedEducation = 0;
  for (const job of outbox.jobs) {
    process.stdout.write(`  ${job.company} … `);
    const wasPortal = classifyLink(job.directLink) === "portal";
    try {
      const next = await resolveJob(job, profile);
      if (!next) {
        droppedEducation++;
        console.log("学历不符，已移除");
        continue;
      }
      updated.push(next);
      const nowPosition = classifyLink(next.directLink) === "position";
      if (wasPortal && nowPosition) {
        resolvedCount++;
        console.log(`→ ${next.title.slice(0, 40)} (${next.matchScore}%)`);
      } else if (!wasPortal) console.log("已是岗位直链");
      else console.log("未匹配到具体岗位");
    } catch (e) {
      console.log(`错误: ${e.message}`);
      updated.push(job);
    }
  }

  outbox.jobs = updated;
  outbox.updatedAt = new Date().toISOString();
  await writeFile(join(root, "data", "outbox.json"), JSON.stringify(outbox, null, 2));

  console.log(`\n完成：${resolvedCount}/${updated.length} 条岗位直链；学历过滤移除 ${droppedEducation} 条`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
