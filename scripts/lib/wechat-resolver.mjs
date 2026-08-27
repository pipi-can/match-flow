/**
 * 从微信公众号文章提取官网/校招门户链接（短链、href、二维码）
 */
import { createHash } from "crypto";
import { readFile, writeFile, mkdir } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { isWeChatArticle, looksLikeCareerPortal } from "./crawlable.mjs";
import { decodeQrFromImageUrl } from "./qr-decode.mjs";
import { runPool } from "./run-pool.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CACHE_DIR = join(root, "data", "wechat-cache");
const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const RESOLVER_VERSION = 2;
const MAX_QR_IMAGES = 8;
const QR_CONCURRENCY = 8;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const SKIP_HOST =
  /weixin\.qq\.com|qpic\.cn|w3\.org|qq\.com\/connect|res\.wx\.qq\.com|wx\.qlogo\.cn/i;
const SKIP_QR =
  /^https?:\/\/(?:u\.wechat\.com|.*\.wjx\.top|weixin\.qq\.com\/(?:f|r)\/)/i;

function cacheKey(url) {
  return createHash("sha256").update(url).digest("hex").slice(0, 16);
}

async function loadCache(url) {
  try {
    const raw = JSON.parse(await readFile(join(CACHE_DIR, `${cacheKey(url)}.json`), "utf-8"));
    if (Date.now() - raw.fetchedAt > TTL_MS) return null;
    if (!raw.portalLink && (raw.resolverVersion ?? 1) < RESOLVER_VERSION) return null;
    return raw;
  } catch {
    return null;
  }
}

async function saveCache(url, portalLink, via) {
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(
    join(CACHE_DIR, `${cacheKey(url)}.json`),
    JSON.stringify(
      {
        articleUrl: url,
        portalLink,
        via: via ?? null,
        resolverVersion: RESOLVER_VERSION,
        fetchedAt: Date.now(),
      },
      null,
      2,
    ),
  );
}

function extractCandidateUrls(html) {
  const urls = new Set();
  for (const m of html.matchAll(/source_url:\s*['"]([^'"]+)/g)) urls.add(m[1]);
  for (const m of html.matchAll(/data-link=['"]([^'"]+)/g)) urls.add(m[1]);
  for (const m of html.matchAll(/href=["'](https?:\/\/[^"']+)["']/gi)) {
    urls.add(m[1].replace(/&amp;/g, "&"));
  }
  for (const m of html.matchAll(/https?:\/\/t\.[a-z0-9.-]+\/[^\s"'<>]+/gi)) urls.add(m[0]);
  for (const m of html.matchAll(
    /https?:\/\/[^\s"'<>]*(?:zhiye|mokahr|feishu|hotjob|beisen|campus|career|recruit|zhaopin|jobs|51job)[^\s"'<>]*/gi,
  )) {
    urls.add(m[0].replace(/&amp;/g, "&"));
  }
  return [...urls].filter((u) => u.startsWith("http") && !SKIP_HOST.test(u));
}

function extractArticleImages(html) {
  const urls = new Set();
  for (const m of html.matchAll(/(?:data-src|src)=["']([^"']+)["']/g)) {
    let u = m[1].replace(/&amp;/g, "&");
    if (u.startsWith("//")) u = `https:${u}`;
    if (/qpic\.cn|mmbiz/.test(u) && /wx_fmt=(png|jpeg|jpg)/i.test(u) && !/gif/i.test(u)) {
      urls.add(u);
    }
  }
  return [...urls].slice(0, MAX_QR_IMAGES);
}

async function followToPortal(url) {
  if (SKIP_QR.test(url)) return null;
  if (looksLikeCareerPortal(url)) return url;
  try {
    const res = await fetch(url, { headers: { "User-Agent": UA }, redirect: "follow" });
    if (looksLikeCareerPortal(res.url)) return res.url;
  } catch {
    /* 短链重定向过多等情况，忽略 */
  }
  return null;
}

async function resolveFromQrImages(html, articleUrl) {
  const images = extractArticleImages(html);
  const hits = await runPool(images, QR_CONCURRENCY, async (img) => {
    try {
      const text = await decodeQrFromImageUrl(img, articleUrl);
      if (!text || !/^https?:\/\//i.test(text) || SKIP_QR.test(text)) return null;
      const portal = await followToPortal(text);
      return portal ? { portal, via: `qr:${text.slice(0, 80)}` } : null;
    } catch {
      return null;
    }
  });
  return hits.find(Boolean) ?? null;
}

/**
 * @param {string} articleUrl 微信公众号文章链接
 * @returns {Promise<string|null>} 解析出的官网门户，失败返回 null
 */
export async function resolveWeChatPortal(articleUrl) {
  if (!isWeChatArticle(articleUrl)) return null;

  const cached = await loadCache(articleUrl);
  if (cached) return cached.portalLink || null;

  let html;
  try {
    const res = await fetch(articleUrl, { headers: { "User-Agent": UA }, redirect: "follow" });
    html = await res.text();
  } catch {
    await saveCache(articleUrl, null, null);
    return null;
  }

  if (/环境异常|完成验证/.test(html)) {
    await saveCache(articleUrl, null, "captcha");
    return null;
  }

  for (const u of extractCandidateUrls(html)) {
    const portal = await followToPortal(u);
    if (portal) {
      await saveCache(articleUrl, portal, u);
      return portal;
    }
  }

  const qr = await resolveFromQrImages(html, articleUrl);
  if (qr) {
    await saveCache(articleUrl, qr.portal, qr.via);
    return qr.portal;
  }

  await saveCache(articleUrl, null, null);
  return null;
}
