/**
 * 分层门户解析：API 优先 → Playwright → HTML BFS
 */
import {
  detectPortalType,
  crawlZhiyePortal,
  crawlMokaPortal,
  zhiyeJobUrl,
  mokaJobUrl,
} from "./portal-crawl.mjs";
import { crawlHtmlPortal, mergeJobCandidates } from "./portal-html-crawl.mjs";
import { crawlBrowserPortal } from "./portal-browser-crawl.mjs";
import { loadSiteConfig, getSiteEntry, shouldUseBrowser } from "./site-config.mjs";
import { loadPortalCache, savePortalCache } from "./portal-cache.mjs";
import { isWeChatArticle, looksLikeCareerPortal } from "./crawlable.mjs";
import { filterCampusJobs } from "./campus-filter.mjs";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function collectApiJobs(resolvedLink, portalType, entry) {
  const jobs = [];

  if (portalType === "zhiye") {
    const { jobs: list, apiLayer } = await crawlZhiyePortal(resolvedLink, {
      titleFilter: null,
      portalId: entry?.portalId ?? null,
    });
    for (const j of list) {
      jobs.push({ ...j, directLink: zhiyeJobUrl(resolvedLink, j), _layer: apiLayer || "JobAd" });
    }
  } else if (portalType === "moka") {
    const crawled = await crawlMokaPortal(resolvedLink, { titleFilter: null });
    for (const j of crawled?.jobs ?? []) {
      jobs.push({
        ...j,
        directLink: mokaJobUrl(crawled.orgId, crawled.siteId, j.id),
        _layer: "Moka",
      });
    }
  }

  return jobs;
}

/**
 * 按 site-config 分层爬取门户，返回合并候选与元信息。
 */
export async function resolvePortalJobs(portalLink, opts = {}) {
  if (isWeChatArticle(portalLink)) {
    return {
      resolvedLink: portalLink,
      portalType: "wechat",
      merged: [],
      layers: [{ name: "skip", count: 0, reason: "wechat" }],
      primaryLayer: "none",
      aliasUsed: false,
    };
  }

  const config = await loadSiteConfig();
  const { resolvedLink, entry, defaults } = getSiteEntry(portalLink, config);
  const portalType = entry?.type === "beisen" || entry?.type === "beisen-legacy"
    ? "zhiye"
    : detectPortalType(resolvedLink);

  const cached = await loadPortalCache(resolvedLink);
  if (cached) {
    return {
      resolvedLink: cached.resolvedLink ?? resolvedLink,
      portalType: cached.portalType ?? portalType,
      merged: filterCampusJobs(cached.jobs),
      layers: [{ name: "cache", count: cached.jobs.length, fetchedAt: cached.fetchedAt }],
      primaryLayer: "cache",
      aliasUsed: resolvedLink !== portalLink,
      fromCache: true,
    };
  }

  const layers = [];
  const delayMs = defaults.requestDelayMs ?? 2000;

  const apiJobs = await collectApiJobs(resolvedLink, portalType, entry);
  if (apiJobs.length) layers.push({ name: "api", jobs: apiJobs });

  let browserJobs = [];
  if (shouldUseBrowser(entry, apiJobs.length)) {
    await sleep(delayMs);
    const browser = await crawlBrowserPortal(resolvedLink, entry, defaults);
    browserJobs = browser.jobs ?? [];
    if (browserJobs.length) {
      layers.push({ name: "browser", jobs: browserJobs, meta: browser });
    } else if (browser.error) {
      layers.push({ name: "browser", jobs: [], meta: { error: browser.error } });
    }
  }

  let htmlJobs = [];
  const allowHtml =
    defaults.htmlFallback !== false &&
    (looksLikeCareerPortal(resolvedLink) || entry);
  const needHtml =
    allowHtml &&
    (apiJobs.length === 0 || (browserJobs.length === 0 && entry?.type !== "beisen"));
  if (needHtml) {
    await sleep(delayMs);
    const { jobs, pagesVisited } = await crawlHtmlPortal(resolvedLink);
    htmlJobs = jobs;
    layers.push({ name: "html", jobs: htmlJobs, meta: { pagesVisited } });
  }

  const merged = filterCampusJobs(
    mergeJobCandidates(apiJobs, browserJobs, htmlJobs),
  );

  const layerSummary = layers.map((l) => ({
    name: l.name,
    count: l.jobs.length,
    ...(l.meta ?? {}),
  }));

  const primaryLayer =
    apiJobs.length ? "api" : browserJobs.length ? "browser" : htmlJobs.length ? "html" : "none";

  if (merged.length > 0) {
    await savePortalCache(resolvedLink, {
      resolvedLink,
      portalType,
      jobs: merged,
      primaryLayer,
      layers: layerSummary,
    });
  }

  return {
    resolvedLink,
    portalType,
    merged,
    layers: layerSummary,
    primaryLayer,
    aliasUsed: resolvedLink !== portalLink,
  };
}

export function formatCrawlMeta(result) {
  const parts = [];
  if (result.aliasUsed) parts.push(`别名→${new URL(result.resolvedLink).host}`);
  const layer = result.layers.find((l) => l.name === result.primaryLayer);
  if (result.primaryLayer === "cache") {
    const layer = result.layers.find((l) => l.name === "cache");
    parts.push(`缓存 ${layer?.count ?? 0} 条`);
  } else if (layer?.name === "api") parts.push(`API ${layer.count} 条`);
  else if (layer?.name === "browser") parts.push(`浏览器 ${layer.count} 条`);
  else if (layer?.name === "html") parts.push(`HTML ${layer.count} 条/${layer.pagesVisited ?? 0} 页`);
  else parts.push("未抓到候选");
  return parts.join("，");
}
