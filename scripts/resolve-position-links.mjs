#!/usr/bin/env node
/**
 * Round 2：读 scan-candidates 队列 → 进官网拉全量 JD（优先本地缓存）→ 仅 ≥60 分写入 Outbox
 */
import { fork } from "child_process";
import { readFile, writeFile, unlink } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import os from "os";
import { runPool } from "./lib/run-pool.mjs";
import {
  parseResumeEducation,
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
import { resolveWeChatPortal } from "./lib/wechat-resolver.mjs";
import { isCampusJob } from "./lib/campus-filter.mjs";
import {
  buildProfileFromInbox,
  scoreJob,
  buildMatchAnalysis,
} from "./lib/job-matcher.mjs";
import { inPublishDateRange, readPublishDateRange } from "./lib/date-range.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIN_MATCH_SCORE = 85;
const scriptPath = fileURLToPath(import.meta.url);

function parseArgs() {
  const args = process.argv.slice(2);
  const cpus = os.cpus().length;
  let workers = Number(process.env.RESOLVE_WORKERS) || Math.max(2, cpus);
  let concurrency = Number(process.env.RESOLVE_CONCURRENCY) || 16;
  let shardIndex = null;
  let shardTotal = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--workers") workers = Math.max(1, Number(args[++i]) || 1);
    else if (args[i] === "--concurrency") concurrency = Math.max(1, Number(args[++i]) || 1);
    else if (args[i] === "--shard") {
      shardIndex = Number(args[++i]);
      shardTotal = Number(args[++i]);
    }
  }
  if (shardIndex == null && workers === 1) concurrency = Math.max(concurrency, 32);
  return { workers, concurrency, shardIndex, shardTotal };
}

function outboxPath(shardIndex) {
  return shardIndex == null
    ? join(root, "data", "outbox.json")
    : join(root, "data", `outbox-shard-${shardIndex}.json`);
}

function logPrefix(shardIndex) {
  return shardIndex == null ? "" : `[W${shardIndex}] `;
}

function companyKey(name) {
  return (name || "").replace(/\s+/g, "").slice(0, 8);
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

function titleKeywordRank(job, profile) {
  const title = (job.title ?? "").toLowerCase();
  let n = 0;
  for (const tok of profile.targetTokens ?? []) {
    if (title.includes(tok.toLowerCase())) n++;
  }
  return n;
}

function pickBest(positions, profile) {
  let best = null;
  for (const p of positions) {
    if (!isCampusJob(p)) continue;
    const scored = scoreJob(p, profile);
    if (scored.filtered || scored.score < MIN_MATCH_SCORE) continue;
    const rank = titleKeywordRank(p, profile);
    const bestRank = best ? titleKeywordRank(best, profile) : -1;
    if (!best || scored.score > best.score || (scored.score === best.score && rank > bestRank)) {
      best = { ...p, ...scored };
    }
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
  let portalLink = normalizeUrl(candidate.portalLink ?? candidate.directLink);
  let wechatResolved = false;

  if (isWeChatArticle(portalLink)) {
    const extracted = await resolveWeChatPortal(portalLink);
    if (extracted) {
      portalLink = normalizeUrl(extracted);
      wechatResolved = true;
    }
  }

  if (!(await shouldCrawlPortal(portalLink))) {
    return { skip: "no-portal", wechatResolved };
  }

  if (existingJob && (existingJob.matchScore ?? 0) >= MIN_MATCH_SCORE) {
    let job = existingJob;
    if (/mokahr\.com/i.test(job.directLink)) {
      job = { ...job, directLink: normalizeMokaDirectLink(job.directLink) };
    }
    if (classifyLink(job.directLink) === "position") {
      const valid = await isPositionLinkValid(job);
      if (valid) return { job, fromCache: true, wechatResolved };
    }
  }

  const crawl = await resolvePortalJobs(portalLink);
  const best = pickBest(crawl.merged, profile);
  if (!best || !jobBelongsToPortal(best, portalLink, crawl.resolvedLink)) {
    return { skip: "no-match", fromCache: crawl.fromCache, wechatResolved };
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
      matchAnalysis: buildMatchAnalysis(best, best, metaText, crawl.merged.length),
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
    wechatResolved,
  };
}

async function flushOutbox(matched, destPath) {
  const sorted = [...matched].sort((a, b) => b.matchScore - a.matchScore);
  await writeFile(destPath, JSON.stringify({ jobs: sorted, updatedAt: new Date().toISOString() }, null, 2));
}

async function mergeShardOutboxes(shardTotal) {
  const byCompany = new Map();
  for (let i = 0; i < shardTotal; i++) {
    const path = outboxPath(i);
    try {
      const shard = JSON.parse(await readFile(path, "utf-8"));
      for (const j of shard.jobs ?? []) {
        const key = companyKey(j.company);
        const prev = byCompany.get(key);
        if (!prev || (j.matchScore ?? 0) > (prev.matchScore ?? 0)) byCompany.set(key, j);
      }
      await unlink(path);
    } catch {
      /* shard 不存在则跳过 */
    }
  }
  return [...byCompany.values()].sort((a, b) => b.matchScore - a.matchScore);
}

function spawnWorker(shardIndex, shardTotal, concurrency) {
  return new Promise((resolve, reject) => {
    const child = fork(
      scriptPath,
      ["--shard", String(shardIndex), String(shardTotal), "--concurrency", String(concurrency)],
      { stdio: "inherit", env: process.env },
    );
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`worker ${shardIndex} exit ${code}`))));
  });
}

function createLock() {
  let chain = Promise.resolve();
  return (fn) => {
    const run = chain.then(fn);
    chain = run.catch(() => {});
    return run;
  };
}

async function runResolve(opts) {
  const { concurrency, shardIndex, shardTotal } = opts;
  const prefix = logPrefix(shardIndex);
  const destPath = outboxPath(shardIndex);

  const inbox = JSON.parse(await readFile(join(root, "data", "inbox.json"), "utf-8"));
  const { earliest, latest } = readPublishDateRange(inbox);
  let candidates = [];
  try {
    candidates = JSON.parse(await readFile(join(root, "data", "scan-candidates.json"), "utf-8"));
  } catch {
    console.error("缺少 scan-candidates.json，请先运行 scan-sources.mjs");
    process.exit(1);
  }
  if (latest) {
    const before = candidates.length;
    candidates = candidates.filter((c) =>
      inPublishDateRange(c.publishDate, earliest, latest),
    );
    if (before !== candidates.length) {
      console.log(`${prefix}日期区间 ${earliest} ~ ${latest}：队列 ${before} → ${candidates.length}`);
    }
  }

  let existingOutbox = { jobs: [] };
  try {
    existingOutbox = JSON.parse(await readFile(join(root, "data", "outbox.json"), "utf-8"));
  } catch {
    /* empty */
  }

  const profile = buildProfileFromInbox(inbox);
  const purged = await purgeExpiredPortalCaches();
  const { count: cacheFileCount } = await cacheStats();
  const t0 = Date.now();

  const existingByCompany = new Map();
  for (const j of existingOutbox.jobs ?? []) {
    if ((j.matchScore ?? 0) >= MIN_MATCH_SCORE) {
      existingByCompany.set(companyKey(j.company), j);
    }
  }

  console.log(`二次解析：${candidates.length} 家公司（队列），目标：${profile.targetTokens.join(" / ")}`);
  console.log(
    `垂直方向：${profile.verticalDirection}（画像 ${profile.mainDirection}·${profile.confidence}）— ${profile.reason.slice(0, 60)}`,
  );
  console.log(`推荐方向：${profile.recommendations.primary.slice(0, 4).join("、")}`);
  console.log(`简历：${educationLabel(profile.resumeEducation)} · ${profile.school.name || "院校未识别"}（${profile.school.tier}）`);
  console.log(`${prefix}匹配策略：JD 垂直度校验 ≥${MIN_MATCH_SCORE} 分，以 JD 工作内容为准`);
  const workerLabel =
    shardIndex == null ? `单进程并发 ${concurrency}` : `分片 ${shardIndex + 1}/${shardTotal}，并发 ${concurrency}`;
  console.log(`${prefix}过期缓存已清理 ${purged} 个；本地缓存 ${cacheFileCount} 个门户；${workerLabel}`);

  const deduped = [];
  const seen = new Set();
  for (const c of candidates) {
    const key = companyKey(c.company);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(c);
  }

  let directPortalN = 0;
  let wechatN = 0;
  for (const c of deduped) {
    const link = c.portalLink ?? c.directLink ?? "";
    if (isWeChatArticle(link)) wechatN++;
    else if (await shouldCrawlPortal(link)) directPortalN++;
  }
  if (shardIndex == null) {
    console.log(
      `${prefix}队列构成：直接官网 ${directPortalN} 家，微信文章 ${wechatN} 家（解析时会尝试提取官网），其余 ${deduped.length - directPortalN - wechatN} 家`,
    );
  }

  let queue = deduped;
  if (shardIndex != null) {
    // 微信文章与官网交错分片，避免慢任务堆在同一 worker
    const wechat = [];
    const direct = [];
    for (const c of deduped) {
      if (isWeChatArticle(c.portalLink ?? c.directLink ?? "")) wechat.push(c);
      else direct.push(c);
    }
    const interleaved = [];
    const maxLen = Math.max(wechat.length, direct.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < direct.length) interleaved.push(direct[i]);
      if (i < wechat.length) interleaved.push(wechat[i]);
    }
    queue = interleaved.filter((_, i) => i % shardTotal === shardIndex);
    console.log(`${prefix}本分片 ${queue.length} 家（总 ${deduped.length}）`);
  }

  const matched = [];
  const matchedKeys = new Set();
  let resolvedCount = 0;
  let skipped = 0;
  let noPortal = 0;
  let noMatch = 0;
  let wechatExtracted = 0;
  let cacheHits = 0;
  let done = 0;
  const withLock = createLock();

  const liveFlush = shardIndex == null;

  await runPool(queue, concurrency, async (candidate) => {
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
        console.log(`${prefix}  ${candidate.company} … 已匹配，跳过`);
        return;
      }

      const result = await resolveCandidate(candidate, profile, prev);

      if (result?.skip === "no-portal") {
        await withLock(() => {
          if (result.wechatResolved) wechatExtracted++;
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
        if (result?.wechatResolved) wechatExtracted++;
        if (!matchedKeys.has(key)) {
          matchedKeys.add(key);
          matched.push(job);
          if (!prev || classifyLink(prev.directLink) === "portal") resolvedCount++;
          if (liveFlush) await flushOutbox(matched, destPath);
          const tag = result?.fromCache ? "缓存" : "新爬";
          console.log(`${prefix}  ${candidate.company} → ${job.title.slice(0, 40)} (${job.matchScore}%) [${tag}]`);
        }
      });
    } catch (e) {
      await withLock(() => {
        noMatch++;
        done++;
      });
      console.log(`${prefix}  ${candidate.company} … 错误: ${e.message}`);
    }

    const progress = await withLock(() => done);
    if (progress % 50 === 0) {
      const count = await withLock(() => matched.length);
      console.log(`${prefix}— 进度 ${progress}/${queue.length}，Outbox ${count} 条 —`);
    }
  });

  await flushOutbox(matched, destPath);

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(
    `\n${prefix}完成：Outbox ${matched.length} 条（≥${MIN_MATCH_SCORE} 分），耗时 ${elapsed}s；` +
      `处理 ${queue.length} 家；缓存命中 ${cacheHits}；新匹配 ${resolvedCount}；跳过 ${skipped}；` +
      `无门户 ${noPortal}；微信提取官网 ${wechatExtracted} 家；官网无匹配 ${noMatch}`,
  );

  return { matched, stats: { cacheHits, resolvedCount, skipped, noPortal, wechatExtracted, noMatch, elapsed } };
}

async function main() {
  const { workers, concurrency, shardIndex, shardTotal } = parseArgs();

  if (shardIndex != null) {
    await runResolve({ concurrency, shardIndex, shardTotal });
    return;
  }

  if (workers <= 1) {
    await runResolve({ concurrency, shardIndex: null, shardTotal: null });
    return;
  }

  const cpus = os.cpus().length;
  console.log(`多进程模式：${workers} 个 worker × 并发 ${concurrency} = ${workers * concurrency} 路并行（CPU ${cpus} 核）`);
  const t0 = Date.now();

  await Promise.all(
    Array.from({ length: workers }, (_, i) => spawnWorker(i, workers, concurrency)),
  );

  const merged = await mergeShardOutboxes(workers);
  await writeFile(
    outboxPath(null),
    JSON.stringify({ jobs: merged, updatedAt: new Date().toISOString() }, null, 2),
  );

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n全部 worker 完成：合并 Outbox ${merged.length} 条，总耗时 ${elapsed}s`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
