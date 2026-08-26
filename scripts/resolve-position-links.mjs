#!/usr/bin/env node
/**
 * Round 2：读 scan-candidates 队列 → 进官网拉全量 JD（优先本地缓存）→ 仅 ≥60 分写入 Outbox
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
  normalizeUrl,
  normalizeMokaDirectLink,
  isZhiyeJobLinkOpen,
  isMokaJobLinkOpen,
} from "./lib/portal-crawl.mjs";
import { resolvePortalJobs, formatCrawlMeta } from "./lib/portal-resolver.mjs";
import { purgeExpiredPortalCaches } from "./lib/portal-cache.mjs";
import { shouldCrawlPortal } from "./lib/crawlable.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIN_MATCH_SCORE = 60;
const CONCURRENCY = 12;
const OUTBOX_PATH = join(root, "data", "outbox.json");

const EXCLUDE_TITLE = /纯销售|销售管培|行政|财务|会计|主播|艺人|编导|直播运营|商务拓展/;

function companyKey(name) {
  return (name || "").replace(/\s+/g, "").slice(0, 8);
}

function buildMatchProfile(inbox) {
  const target = inbox.resume?.targetRoles ?? "";
  const raw = inbox.resume?.rawText ?? "";
  const notes = inbox.resume?.notes ?? "";
  const corpus = `${target} ${notes} ${raw}`.toLowerCase();

  const targetTokens = target
    .split(/[/、,，|；;\n|]+/)
    .map((s) => s.replace(/^意向岗位[：:]\s*/, "").trim())
    .filter((s) => s.length >= 2);

  const lexicon = {
    image: [
      "imatest", "isp", "cmos", "camera", "iq", "画质", "sensor", "模组", "图卡", "色彩", "光学", "成像",
    ],
    embedded: [
      "嵌入式", "linux", "c++", "qt", "ethercat", "soem", "上位机", "驱动", "bsp", "固件", "epoll",
      "socket", "ipc", "cmake", "gdb", "valgrind", "sqlite", "ffmpeg",
    ],
    software: ["python", "java", "go", "后端", "客户端", "软件", "开发", "git", "shell"],
  };

  const domainScores = Object.fromEntries(
    Object.entries(lexicon).map(([k, words]) => [
      k,
      words.reduce((n, w) => n + (corpus.includes(w.toLowerCase()) ? 1 : 0), 0),
    ]),
  );
  const primary =
    Object.entries(domainScores).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "software";

  const resumeKeywords = [
    ...new Set([...targetTokens, ...lexicon[primary]].filter((k) => k.length >= 2 && corpus.includes(k.toLowerCase()))),
  ];

  return { targetTokens, resumeKeywords, corpus, primary, resumeEducation: parseResumeEducation(raw, notes) };
}

function titleBoostRules(profile) {
  if (profile.primary === "embedded") {
    return [
      [/嵌入式.*(?:软件|linux|开发|工程师)|bsp|驱动开发|固件工程师/i, 28],
      [/c\+\+|linux|qt|上位机|ethercat|soem|socket|epoll|ipc/i, 20],
      [/软件工程师|软件开发|后端|客户端|fpga|单片机|mcu/i, 16],
      [/测试工程师|测试开发|硬件测试/i, 12],
      [/算法工程师|算法开发/i, -12],
      [/产品经理|运营|销售/i, -20],
      [/实习/i, -4],
    ];
  }
  if (profile.primary === "image") {
    return [
      [/camera.*测试|测试.*camera|影像.*测试|图像.*测试|iq|画质.*测试|光学.*测试/i, 28],
      [/camera|影像|图像|画质|光学|isp|sensor|模组/i, 15],
      [/测试工程师|测试开发|质量工程师|评测/i, 18],
      [/算法工程师|算法开发/i, -15],
      [/产品经理|运营/i, -20],
      [/实习/i, -6],
    ];
  }
  return [
    [/软件工程师|软件开发|后端|客户端|c\+\+|java|go|python/i, 20],
    [/测试工程师|测试开发/i, 14],
    [/算法工程师/i, -10],
    [/产品经理|运营|销售/i, -20],
    [/实习/i, -4],
  ];
}

function domainBlobBoost(profile, blob) {
  let extra = 0;
  if (profile.primary === "embedded") {
    if (/ethercat|soem|epoll|socket|qt|qml|sqlite|cmake|valgrind|gdb|git|makefile/i.test(blob)) extra += 12;
    if (/linux|嵌入式|c\+\+|驱动|上位机|ipc|多线程/i.test(blob)) extra += 10;
  } else if (profile.primary === "image") {
    if (/imatest|图卡|客观.*主观|iso 12233/i.test(blob)) extra += 12;
    if (/isp|sensor|信噪比|解析力|色彩还原/i.test(blob)) extra += 8;
  }
  return extra;
}

function passesEducation(job, profile) {
  const level = parseJobRequiredEducation(job.title, job.duty, job.require, job.education);
  return isEducationEligible(profile.resumeEducation, level);
}

function classifyLink(url) {
  const u = url.toLowerCase();
  if (
    /niuqizp\.com\/job-|campus-recruitment\/[^/]+\/\d+\?jobid=|\/job\/[a-z0-9_-]+|campus-recruitment\/[^/]+\/\d+\/job\/|\/jobs\/\d|jobid=|positionid=|position\/\d|campus_apply\/[^/]+\/\d+|\/recruit\/position\/|detail\?jobadid=|\/campus\/position\//i.test(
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

  for (const [re, delta] of titleBoostRules(profile)) {
    if (re.test(title) || re.test(blob)) score += delta;
  }

  for (const tok of profile.targetTokens) {
    const t = tok.toLowerCase();
    if (t.length >= 2 && blob.toLowerCase().includes(t)) score += 10;
  }
  for (const kw of profile.resumeKeywords) {
    if (blob.toLowerCase().includes(kw.toLowerCase())) score += 4;
  }

  score += domainBlobBoost(profile, blob);

  return Math.min(98, Math.max(0, score));
}

function buildAnalysis(job, profile, score, metaText, candidateCount) {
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
  return `二次解析（${score}%）：${job.title.replace(/\s*\n?\s*置顶\s*$/i, "").trim()}。${fullTag}${hitText}${dutyBrief ? `职责摘要：${dutyBrief}…` : ""}（${metaText}，候选 ${candidateCount} 条）`;
}

function pickBest(positions, profile) {
  let best = null;
  for (const p of positions) {
    const score = scorePosition(p, profile);
    if (score < MIN_MATCH_SCORE) continue;
    if (!best || score > best.score) best = { ...p, score };
  }
  return best;
}

async function isPositionLinkValid(job) {
  const link = job.directLink;
  const portal = job.portalLink ?? job.directLink;
  if (/\.zhiye\.com/i.test(link)) return isZhiyeJobLinkOpen(portal, link);
  if (/mokahr\.com/i.test(link)) return isMokaJobLinkOpen(portal, link);
  return true;
}

async function resolveCandidate(candidate, profile, existingJob) {
  const portalLink = normalizeUrl(candidate.portalLink ?? candidate.directLink);

  if (!(await shouldCrawlPortal(portalLink))) {
    return { skip: "no-portal" };
  }

  if (existingJob && (existingJob.matchScore ?? 0) >= MIN_MATCH_SCORE) {
    let job = existingJob;
    if (/mokahr\.com/i.test(job.directLink)) {
      job = { ...job, directLink: normalizeMokaDirectLink(job.directLink) };
    }
    if (classifyLink(job.directLink) === "position") {
      const valid = await isPositionLinkValid(job);
      if (valid && passesEducation({ title: job.title, duty: job.matchAnalysis, require: "" }, profile)) {
        return job;
      }
    }
  }

  const crawl = await resolvePortalJobs(portalLink);
  const best = pickBest(crawl.merged, profile);
  if (!best) return null;

  const metaText = formatCrawlMeta(crawl);
  return {
    company: candidate.company,
    title: best.title.replace(/\s*\n?\s*置顶\s*$/i, "").trim(),
    directLink: best.directLink ?? crawl.resolvedLink,
    portalLink: crawl.resolvedLink,
    publishDate: candidate.publishDate,
    matchScore: best.score,
    matchAnalysis: buildAnalysis(best, profile, best.score, metaText, crawl.merged.length),
    sourceSiteId: candidate.sourceSiteId,
    sourceSiteName: candidate.sourceSiteName,
    sourceUrl: candidate.sourceUrl,
    location: candidate.location || "",
    department: candidate.department || "",
    id: existingJob?.id ?? crypto.randomUUID(),
    createdAt: existingJob?.createdAt ?? new Date().toISOString(),
    status: "new",
  };
}

async function flushOutbox(matched) {
  const sorted = [...matched].sort((a, b) => b.matchScore - a.matchScore);
  await writeFile(OUTBOX_PATH, JSON.stringify({ jobs: sorted, updatedAt: new Date().toISOString() }, null, 2));
}

async function runPool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

function createLock() {
  let chain = Promise.resolve();
  return (fn) => {
    const run = chain.then(fn);
    chain = run.catch(() => {});
    return run;
  };
}

async function main() {
  const inbox = JSON.parse(await readFile(join(root, "data", "inbox.json"), "utf-8"));
  let candidates = [];
  try {
    candidates = JSON.parse(await readFile(join(root, "data", "scan-candidates.json"), "utf-8"));
  } catch {
    console.error("缺少 scan-candidates.json，请先运行 scan-sources.mjs");
    process.exit(1);
  }

  let existingOutbox = { jobs: [] };
  try {
    existingOutbox = JSON.parse(await readFile(join(root, "data", "outbox.json"), "utf-8"));
  } catch {
    /* empty */
  }

  const profile = buildMatchProfile(inbox);
  const purged = await purgeExpiredPortalCaches();

  const existingByCompany = new Map();
  for (const j of existingOutbox.jobs ?? []) {
    if ((j.matchScore ?? 0) >= MIN_MATCH_SCORE) {
      existingByCompany.set(companyKey(j.company), j);
    }
  }

  console.log(`二次解析：${candidates.length} 家公司（队列），方向：${profile.primary}，目标：${profile.targetTokens.join(" / ")}`);
  console.log(`简历最高学历：${profile.resumeEducation || "未识别"}`);
  console.log(`Outbox 仅保留 ≥${MIN_MATCH_SCORE} 分；过期缓存已清理 ${purged} 个；并发 ${CONCURRENCY}，匹配即写入 Outbox`);

  const deduped = [];
  const seen = new Set();
  for (const c of candidates) {
    const key = companyKey(c.company);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(c);
  }

  const matched = [];
  const matchedKeys = new Set();
  let resolvedCount = 0;
  let skipped = 0;
  let noPortal = 0;
  let noMatch = 0;
  let done = 0;
  const withLock = createLock();

  await runPool(deduped, CONCURRENCY, async (candidate) => {
    const key = companyKey(candidate.company);
    const prev = existingByCompany.get(key);

    try {
      if (
        prev &&
        prev.matchScore >= MIN_MATCH_SCORE &&
        classifyLink(prev.directLink) === "position"
      ) {
        await withLock(async () => {
          if (!matchedKeys.has(key)) {
            matchedKeys.add(key);
            matched.push(prev);
            skipped++;
          }
          done++;
        });
        console.log(`  ${candidate.company} … 已匹配，跳过`);
        return;
      }

      const job = await resolveCandidate(candidate, profile, prev);

      if (job?.skip === "no-portal") {
        await withLock(() => {
          noPortal++;
          done++;
        });
        return;
      }

      if (!job || job.matchScore < MIN_MATCH_SCORE) {
        await withLock(() => {
          noMatch++;
          done++;
        });
        return;
      }

      await withLock(async () => {
        done++;
        if (!matchedKeys.has(key)) {
          matchedKeys.add(key);
          matched.push(job);
          if (!prev || classifyLink(prev.directLink) === "portal") resolvedCount++;
          await flushOutbox(matched);
          console.log(`  ${candidate.company} → ${job.title.slice(0, 40)} (${job.matchScore}%)`);
        }
      });
    } catch (e) {
      await withLock(() => {
        noMatch++;
        done++;
      });
      console.log(`  ${candidate.company} … 错误: ${e.message}`);
    }

    const progress = await withLock(() => done);
    if (progress % 50 === 0) {
      const count = await withLock(() => matched.length);
      console.log(`— 进度 ${progress}/${deduped.length}，Outbox ${count} 条 —`);
    }
  });

  await flushOutbox(matched);

  console.log(
    `\n完成：Outbox ${matched.length} 条（≥${MIN_MATCH_SCORE} 分）；` +
      `新匹配 ${resolvedCount}；跳过 ${skipped}；无门户 ${noPortal}；无匹配 ${noMatch}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
