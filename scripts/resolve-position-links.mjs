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
  educationLabel,
} from "./lib/education.mjs";
import {
  normalizeUrl,
  normalizeMokaDirectLink,
  isZhiyeJobLinkOpen,
  isMokaJobLinkOpen,
} from "./lib/portal-crawl.mjs";
import { resolvePortalJobs, formatCrawlMeta } from "./lib/portal-resolver.mjs";
import { purgeExpiredPortalCaches, cacheStats } from "./lib/portal-cache.mjs";
import { shouldCrawlPortal, isWeChatArticle } from "./lib/crawlable.mjs";
import { isCampusJob, isSocialRecruitmentAnnouncement } from "./lib/campus-filter.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIN_MATCH_SCORE = 60;
const CONCURRENCY = 12;
const OUTBOX_PATH = join(root, "data", "outbox.json");

function companyKey(name) {
  return (name || "").replace(/\s+/g, "").slice(0, 8);
}

const EXCLUDE_TITLE = /纯销售|销售管培|行政|财务|会计|主播|艺人|编导|直播运营|商务拓展|售前支持|IT售前/;
const GENERIC_TERMS = new Set(["软件", "开发", "测试", "工程师", "技术", "岗位", "负责", "工作"]);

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
      "socket", "ipc", "cmake", "gdb", "valgrind", "sqlite", "ffmpeg", "多线程", "makefile", "shell",
    ],
    software: ["python", "java", "go", "后端", "客户端", "git"],
  };

  const domainScores = Object.fromEntries(
    Object.entries(lexicon).map(([k, words]) => [
      k,
      words.reduce((n, w) => n + (corpus.includes(w.toLowerCase()) ? 1 : 0), 0),
    ]),
  );
  const primary =
    Object.entries(domainScores).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "software";

  const skillTerms = [
    ...new Set([
      ...targetTokens,
      ...lexicon[primary].filter((w) => corpus.includes(w.toLowerCase())),
    ]),
  ].filter((t) => t.length >= 2 && !GENERIC_TERMS.has(t));

  return {
    targetTokens,
    skillTerms,
    corpus,
    primary,
    resumeEducation: parseResumeEducation(raw, notes),
    preferLocation: notes.includes("深圳") ? "深圳" : "",
  };
}

function collectSkillHits(blob, profile) {
  const lower = blob.toLowerCase();
  const hits = [];
  for (const term of profile.skillTerms) {
    const t = term.toLowerCase();
    if (t.length < 2 || GENERIC_TERMS.has(term)) continue;
    if (lower.includes(t) && !hits.includes(term)) hits.push(term);
  }
  return hits;
}

function titleRelevance(title, profile) {
  const t = title.toLowerCase();
  if (profile.primary === "embedded") {
    if (/嵌入式|linux|c\+\+|qt|上位机|bsp|驱动|固件|arm.*软件|mcu.*软件/i.test(title)) return 12;
    if (/软件工程师|软件开发/i.test(title)) return 6;
    if (/fpga|ic验证|数字ic|模拟ic|硬件工程师|射频|光学|算法|售前|销售|产品/i.test(title)) return -18;
    if (/测试工程师|测试开发/i.test(title)) return 2;
  }
  if (/实习/i.test(t)) return -6;
  return 0;
}

function outOfScopePenalty(title, blob, profile) {
  let penalty = 0;
  const text = `${title} ${blob}`.toLowerCase();
  const resumeHas = (w) => profile.corpus.includes(w);

  if (/fpga|verilog|vhdl/i.test(text) && !resumeHas("fpga")) penalty += 28;
  if (/dsp\b|电力电子|充电桩|硬件工程师|pcb/i.test(text) && !/硬件|dsp/i.test(profile.corpus)) penalty += 18;
  if (/售前|销售|商务|管培/i.test(text)) penalty += 30;
  if (/算法工程师|机器学习|深度学习|nlp/i.test(text) && !resumeHas("算法")) penalty += 22;
  if (/博士|ph\.?d/i.test(text) && !resumeHas("博士")) penalty += 25;
  if (/招聘系统|人才网|首页|重磅来袭/i.test(title)) penalty += 40;
  return penalty;
}

function educationAdjustment(jobRequired, resumeLevel) {
  if (!jobRequired || !resumeLevel) return 0;
  if (jobRequired <= resumeLevel) return 0;
  const gap = jobRequired - resumeLevel;
  return -(gap * 20 + 5);
}

function scorePosition(job, profile) {
  const title = job.title ?? "";
  const duty = job.duty ?? "";
  const require = job.require ?? "";
  const blob = `${title} ${duty} ${require}`;

  if (EXCLUDE_TITLE.test(title)) return { score: -1, hits: [], eduNote: null };

  const hits = collectSkillHits(blob, profile);
  const jobRequired = parseJobRequiredEducation(title, duty, require, job.education);
  const eduAdj = educationAdjustment(jobRequired, profile.resumeEducation);

  let score = 18 + hits.length * 11;
  score += titleRelevance(title, profile);
  score += eduAdj;
  score -= outOfScopePenalty(title, blob, profile);

  if (profile.preferLocation && (job.location || blob).includes(profile.preferLocation)) score += 5;

  const eduNote =
    eduAdj < 0
      ? `学历：岗位要求${educationLabel(jobRequired)}，简历${educationLabel(profile.resumeEducation)}`
      : null;

  if (hits.length === 0) score = Math.min(score, 35);
  else if (hits.length === 1) score = Math.min(score, 52);
  else if (hits.length === 2) score = Math.min(score, 68);

  return {
    score: Math.min(95, Math.max(0, Math.round(score))),
    hits,
    eduNote,
  };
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

function buildAnalysis(job, profile, scored, metaText, candidateCount) {
  const blob = `${job.title} ${job.duty ?? ""} ${job.require ?? ""}`;
  const { score, hits, eduNote } = scored;
  const jdLen = blob.replace(/\s+/g, "").length;
  const dutyBrief = (job.duty ?? "").replace(/\r\n/g, " ").slice(0, 120);
  const hitText = hits.length ? `技能命中 ${hits.length} 项：${hits.slice(0, 8).join("、")}。` : "技能命中不足。";
  const eduText = eduNote ? `${eduNote}，已降分。` : "";
  const fullTag = jdLen >= 80 ? "已读完整 JD。" : "";
  return `二次解析（${score}%）：${job.title.replace(/\s*\n?\s*置顶\s*$/i, "").trim()}。${fullTag}${hitText}${eduText}${dutyBrief ? `职责摘要：${dutyBrief}…` : ""}（${metaText}，候选 ${candidateCount} 条）`;
}

function pickBest(positions, profile) {
  let best = null;
  for (const p of positions) {
    if (!isCampusJob(p)) continue;
    const scored = scorePosition(p, profile);
    if (scored.score < MIN_MATCH_SCORE) continue;
    if (!best || scored.score > best.score) best = { ...p, ...scored };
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

function mokaOrgKey(url) {
  const m = (url ?? "").match(/campus-recruitment\/([^/]+)\/(\d+)/i);
  return m ? `${m[1]}/${m[2]}` : null;
}

function jobBelongsToPortal(job, portalLink, resolvedLink) {
  const portal = portalLink ?? resolvedLink ?? "";
  const direct = job.directLink ?? "";
  if (/mokahr\.com/i.test(portal)) {
    const expect = mokaOrgKey(resolvedLink) ?? mokaOrgKey(portal);
    const got = mokaOrgKey(direct);
    if (expect && got && expect !== got) return false;
  }
  if (/\.zhiye\.com/i.test(portal)) {
    try {
      const ph = new URL(portal).hostname.replace(/^www\./, "");
      const dh = new URL(direct).hostname.replace(/^www\./, "");
      if (dh && ph && dh !== ph) return false;
    } catch {
      /* ignore */
    }
  }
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
      if (valid) return { job, fromCache: true };
    }
  }

  const crawl = await resolvePortalJobs(portalLink);
  const best = pickBest(crawl.merged, profile);
  if (!best || !jobBelongsToPortal(best, portalLink, crawl.resolvedLink)) {
    return { skip: "no-match", fromCache: crawl.fromCache };
  }

  const metaText = formatCrawlMeta(crawl);
  return {
    job: {
      company: candidate.company,
      title: best.title.replace(/\s*\n?\s*置顶\s*$/i, "").trim(),
      directLink: best.directLink ?? crawl.resolvedLink,
      portalLink: crawl.resolvedLink,
      publishDate: candidate.publishDate,
      matchScore: best.score,
      matchAnalysis: buildAnalysis(best, profile, best, metaText, crawl.merged.length),
      sourceSiteId: candidate.sourceSiteId,
      sourceSiteName: candidate.sourceSiteName,
      sourceUrl: candidate.sourceUrl,
      location: candidate.location || "",
      department: candidate.department || "",
      id: existingJob?.id ?? crypto.randomUUID(),
      createdAt: existingJob?.createdAt ?? new Date().toISOString(),
      status: "new",
    },
    fromCache: crawl.fromCache,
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
  const { count: cacheFileCount } = await cacheStats();
  const t0 = Date.now();

  const existingByCompany = new Map();
  for (const j of existingOutbox.jobs ?? []) {
    if ((j.matchScore ?? 0) >= MIN_MATCH_SCORE) {
      existingByCompany.set(companyKey(j.company), j);
    }
  }

  console.log(`二次解析：${candidates.length} 家公司（队列），方向：${profile.primary}，目标：${profile.targetTokens.join(" / ")}`);
  console.log(`简历最高学历：${profile.resumeEducation || "未识别"}`);
  console.log(`Outbox 仅保留 ≥${MIN_MATCH_SCORE} 分；过期缓存已清理 ${purged} 个；本地缓存 ${cacheFileCount} 个门户；并发 ${CONCURRENCY}`);

  const deduped = [];
  const seen = new Set();
  for (const c of candidates) {
    const key = companyKey(c.company);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(c);
  }

  let crawlableN = 0;
  let wechatN = 0;
  for (const c of deduped) {
    const link = c.portalLink ?? c.directLink ?? "";
    if (isWeChatArticle(link)) wechatN++;
    if (await shouldCrawlPortal(link)) crawlableN++;
  }
  console.log(`队列构成：可爬官网 ${crawlableN} 家，仅微信链接 ${wechatN} 家，其余 ${deduped.length - crawlableN - wechatN} 家`);

  const matched = [];
  const matchedKeys = new Set();
  let resolvedCount = 0;
  let skipped = 0;
  let noPortal = 0;
  let noMatch = 0;
  let cacheHits = 0;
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

      const result = await resolveCandidate(candidate, profile, prev);

      if (result?.skip === "no-portal") {
        await withLock(() => {
          noPortal++;
          done++;
        });
        return;
      }

      if (result?.skip === "no-match") {
        await withLock(() => {
          if (result.fromCache) cacheHits++;
          noMatch++;
          done++;
        });
        return;
      }

      const job = result?.job ?? result;
      if (!job?.matchScore || job.matchScore < MIN_MATCH_SCORE) {
        await withLock(() => {
          if (result?.fromCache) cacheHits++;
          noMatch++;
          done++;
        });
        return;
      }

      await withLock(async () => {
        done++;
        if (result?.fromCache) cacheHits++;
        if (!matchedKeys.has(key)) {
          matchedKeys.add(key);
          matched.push(job);
          if (!prev || classifyLink(prev.directLink) === "portal") resolvedCount++;
          await flushOutbox(matched);
          const tag = result?.fromCache ? "缓存" : "新爬";
          console.log(`  ${candidate.company} → ${job.title.slice(0, 40)} (${job.matchScore}%) [${tag}]`);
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

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `\n完成：Outbox ${matched.length} 条（≥${MIN_MATCH_SCORE} 分），耗时 ${elapsed}s；` +
      `处理 ${deduped.length} 家；缓存命中 ${cacheHits}；新匹配 ${resolvedCount}；跳过 ${skipped}；` +
      `无门户 ${noPortal}；官网无匹配 ${noMatch}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
