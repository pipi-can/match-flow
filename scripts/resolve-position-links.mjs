#!/usr/bin/env node
/**
 * Round 2：读 scan-candidates 队列 → 进官网拉全量 JD（优先本地缓存）→ 仅 ≥60 分写入 Outbox
 */
import { readFile, writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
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

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const MIN_MATCH_SCORE = 60;
const CONCURRENCY = 12;
const OUTBOX_PATH = join(root, "data", "outbox.json");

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
    `宏观画像：${profile.mainDirection}（${profile.confidence}）— ${profile.reason.slice(0, 80)}`,
  );
  console.log(`推荐方向：${profile.recommendations.primary.slice(0, 4).join("、")}`);
  console.log(`简历：${educationLabel(profile.resumeEducation)} · ${profile.school.name || "院校未识别"}（${profile.school.tier}）`);
  console.log(`匹配策略：方向一致即推荐，不卡具体技能；Outbox ≥${MIN_MATCH_SCORE} 分`);
  console.log(`过期缓存已清理 ${purged} 个；本地缓存 ${cacheFileCount} 个门户；并发 ${CONCURRENCY}`);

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
  console.log(
    `队列构成：直接官网 ${directPortalN} 家，微信文章 ${wechatN} 家（解析时会尝试提取官网），其余 ${deduped.length - directPortalN - wechatN} 家`,
  );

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
      `无门户 ${noPortal}；微信提取官网 ${wechatExtracted} 家；官网无匹配 ${noMatch}`,
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
