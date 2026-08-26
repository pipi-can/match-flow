/**
 * 站点配置：门户别名解析 + 爬取策略
 */
import { readFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { normalizeUrl } from "./portal-crawl.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let cached = null;

export async function loadSiteConfig() {
  if (cached) return cached;
  cached = JSON.parse(await readFile(join(root, "lib", "site-config.json"), "utf8"));
  return cached;
}

function hostKey(url) {
  try {
    return new URL(normalizeUrl(url)).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

/** 将 hr.vivo.com 等别名映射到真实北森/校招门户 */
export function resolvePortalAlias(portalLink, config) {
  const url = normalizeUrl(portalLink);
  const host = hostKey(url);

  if (config.aliases?.[host]) return normalizeUrl(config.aliases[host]);
  if (config.aliases?.[url.replace(/\/$/, "")]) {
    return normalizeUrl(config.aliases[url.replace(/\/$/, "")]);
  }

  for (const [key, target] of Object.entries(config.aliases ?? {})) {
    if (url.includes(key) || host === key.replace(/^www\./, "")) {
      return normalizeUrl(target);
    }
  }
  return url;
}

export function getSiteEntry(portalLink, config) {
  const resolved = resolvePortalAlias(portalLink, config);
  const host = hostKey(resolved);
  const entry = config.sites?.[host] ?? null;
  return { resolvedLink: resolved, host, entry, defaults: config.defaults ?? {} };
}

export function shouldUseBrowser(entry, apiJobCount) {
  if (!entry?.browserFallback) return false;
  if (entry.type === "spa" || entry.type === "beisen-legacy" || entry.type === "feishu") return true;
  return apiJobCount === 0;
}
