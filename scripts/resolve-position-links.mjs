#!/usr/bin/env node
/**
 * 二次解析：进入网申系统各招聘入口，拉取完整 JD，与 inbox 简历比对，更新 outbox 岗位直链。
 */
import { readFile, writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import {
  parseResumeEducation,
  parseJobRequiredEducation,
  isEducationEligible,
} from "./lib/education.mjs";
import {
  detectPortalType,
  normalizeUrl,
  crawlZhiyePortal,
  crawlMokaPortal,
  zhiyeJobUrl,
  mokaJobUrl,
  normalizeMokaDirectLink,
  isZhiyeJobLinkOpen,
  isMokaJobLinkOpen,
  buildTitlePrefilter,
  resolveMokaPortal,
} from "./lib/portal-crawl.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const EXCLUDE_TITLE = /纯销售|销售管培|行政|财务|会计|主播|艺人|编导|直播运营|商务拓展/;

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

function scorePosition(job, profile) {
  const title = job.title ?? "";
  const duty = job.duty ?? "";
  const require = job.require ?? "";
  const blob = `${title} ${duty} ${require}`;

  if (EXCLUDE_TITLE.test(title)) return -1;
  if (!passesEducation({ title, duty, require, education: job.education }, profile)) return -1;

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

  const jdLen = blob.replace(/\s+/g, "").length;
  const dutyBrief = (job.duty ?? "").replace(/\r\n/g, " ").slice(0, 120);
  const hitText = hits.length ? `JD 命中：${hits.slice(0, 6).join("、")}。` : "";
  const fullTag = jdLen >= 80 ? "已读完整 JD。" : "";
  return `二次解析（${score}%）：${job.title}。${fullTag}${hitText}${dutyBrief ? `职责摘要：${dutyBrief}…` : ""}`;
}

function pickBest(positions, profile, minScore = 55) {
  let best = null;
  for (const p of positions) {
    const score = scorePosition(p, profile);
    if (score < minScore) continue;
    if (!best || score > best.score) {
      best = { ...p, score };
    }
  }
  return best;
}

async function resolveZhiye(portalLink, profile) {
  const titleFilter = buildTitlePrefilter(profile);
  const { host, entryPaths, jobs } = await crawlZhiyePortal(portalLink, { titleFilter });

  if (!jobs.length) {
    const { jobs: allJobs } = await crawlZhiyePortal(portalLink, { titleFilter: null });
    if (!allJobs.length) return null;
    const best = pickBest(allJobs, profile);
    if (!best) return null;
    return {
      title: best.title,
      directLink: zhiyeJobUrl(portalLink, best),
      matchScore: best.score,
      matchAnalysis: buildAnalysis(best, profile, best.score),
      crawlMeta: { host, entryPaths, scanned: allJobs.length },
    };
  }

  const best = pickBest(jobs, profile);
  if (!best) return null;

  return {
    title: best.title,
    directLink: zhiyeJobUrl(portalLink, best),
    matchScore: best.score,
    matchAnalysis: buildAnalysis(best, profile, best.score),
    crawlMeta: { host, entryPaths, scanned: jobs.length },
  };
}

async function resolveMokahr(portalLink, profile) {
  const titleFilter = buildTitlePrefilter(profile);
  let crawled = await crawlMokaPortal(portalLink, { titleFilter });

  if (!crawled?.jobs?.length) {
    crawled = await crawlMokaPortal(portalLink, { titleFilter: null });
  }
  if (!crawled?.jobs?.length) return null;

  const best = pickBest(crawled.jobs, profile);
  if (!best) return null;

  return {
    title: best.title,
    directLink: mokaJobUrl(crawled.orgId, crawled.siteId, best.id),
    matchScore: best.score,
    matchAnalysis: buildAnalysis(best, profile, best.score),
    crawlMeta: { orgId: crawled.orgId, siteId: crawled.siteId, scanned: crawled.jobs.length },
  };
}

async function isPositionLinkValid(job) {
  const link = job.directLink;
  const portal = job.portalLink ?? job.directLink;
  if (/\.zhiye\.com/i.test(link)) return isZhiyeJobLinkOpen(portal, link);
  if (/mokahr\.com/i.test(link)) return isMokaJobLinkOpen(portal, link);
  return true;
}

async function resolveJob(job, profile) {
  const portalLink = normalizeUrl(job.portalLink ?? job.directLink);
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

  const portalType = detectPortalType(portalLink);
  let result = null;

  if (portalType === "zhiye") {
    result = await resolveZhiye(portalLink, profile);
  } else if (portalType === "moka") {
    result = await resolveMokahr(portalLink, profile);
  }

  if (!result) {
    const baseAnalysis = job.matchAnalysis.replace(/\s*【二次解析】.*$/, "");
    return {
      ...job,
      portalLink,
      matchAnalysis: `${baseAnalysis} 【二次解析】已进入官网检索，暂未匹配到符合学历与方向的具体岗位，请进校招入口搜索「${job.title.replace(/（.*?）|\(.*?\)|2027.*|校招.*/g, "").trim()}」。`,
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
