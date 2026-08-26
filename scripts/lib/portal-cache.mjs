/**
 * 官网岗位本地缓存：进门户前先查缓存，无缓存或过期则爬取并存全量 JD。
 * 过期：7 天
 */
import { readFile, writeFile, mkdir, readdir, unlink, stat } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { normalizeUrl } from "./portal-crawl.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CACHE_DIR = join(root, "data", "portal-cache");
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hostKey(url) {
  try {
    return new URL(normalizeUrl(url)).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function cachePath(resolvedLink) {
  const host = hostKey(resolvedLink);
  if (!host) return null;
  return join(CACHE_DIR, `${host}.json`);
}

function isJobComplete(job) {
  const body = `${job.duty ?? ""}${job.require ?? ""}`.replace(/\s+/g, "");
  return body.length >= 40 || (job.title && body.length >= 15);
}

export function isCachePayloadComplete(jobs) {
  if (!Array.isArray(jobs) || jobs.length === 0) return false;
  return jobs.every((j) => j.title && isJobComplete(j));
}

async function isExpired(fetchedAt) {
  if (!fetchedAt) return true;
  return Date.now() - new Date(fetchedAt).getTime() > TTL_MS;
}

/** 删除超过 7 天的缓存文件 */
export async function purgeExpiredPortalCaches() {
  let removed = 0;
  try {
    const files = await readdir(CACHE_DIR);
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      const fp = join(CACHE_DIR, f);
      try {
        const data = JSON.parse(await readFile(fp, "utf8"));
        if (await isExpired(data.fetchedAt)) {
          await unlink(fp);
          removed++;
        }
      } catch {
        await unlink(fp).catch(() => {});
        removed++;
      }
    }
  } catch {
    /* 目录不存在 */
  }
  return removed;
}

/** 读取有效缓存；过期则删除并返回 null */
export async function loadPortalCache(resolvedLink) {
  await purgeExpiredPortalCaches();
  const fp = cachePath(resolvedLink);
  if (!fp) return null;

  try {
    const data = JSON.parse(await readFile(fp, "utf8"));
    if (await isExpired(data.fetchedAt)) {
      await unlink(fp);
      return null;
    }
    if (!data.complete || !isCachePayloadComplete(data.jobs)) return null;
    return data;
  } catch {
    return null;
  }
}

/** 爬取成功后写入全量岗位 JD */
export async function savePortalCache(resolvedLink, payload) {
  const { jobs, resolvedLink: link, portalType, primaryLayer, layers } = payload;
  if (!isCachePayloadComplete(jobs)) return false;

  const fp = cachePath(link ?? resolvedLink);
  if (!fp) return false;

  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(
    fp,
    JSON.stringify(
      {
        resolvedLink: link ?? resolvedLink,
        portalType,
        primaryLayer,
        layers,
        jobs,
        jobCount: jobs.length,
        fetchedAt: new Date().toISOString(),
        complete: true,
      },
      null,
      2,
    ),
  );
  return true;
}

export async function cacheStats() {
  try {
    const files = (await readdir(CACHE_DIR)).filter((f) => f.endsWith(".json"));
    return { count: files.length, dir: CACHE_DIR };
  } catch {
    return { count: 0, dir: CACHE_DIR };
  }
}
