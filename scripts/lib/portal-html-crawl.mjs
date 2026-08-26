/**
 * 通用官网 HTML 爬取：读页面源码、跟链接、提取 JD（不限北森/Moka）。
 */
import { normalizeUrl } from "./portal-crawl.mjs";

const UA = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "zh-CN,zh;q=0.9",
};

const MAX_PAGES = 45;
const MAX_DEPTH = 3;
const FETCH_MS = 15000;

const JOB_LINK =
  /job|jobs|campus|recruit|position|career|zhaopin|opening|vacancy|post|detail|apply|校招|实习|岗位|职位|jobadid|jobid|positionid|#/i;
const SKIP_LINK =
  /login|signin|register|signup|privacy|policy|javascript:|mailto:|\.pdf|\.jpg|\.png|\.css|\.js$|logout|cookie|weixin|wechat|facebook|twitter|linkedin/i;
const JOB_PAGE =
  /工作职责|岗位职责|职位描述|任职要求|任职资格|职位要求|岗位描述|JD|job description|responsibilit/i;

function hostKey(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function sameSite(a, b) {
  const ha = hostKey(a);
  const hb = hostKey(b);
  if (!ha || !hb) return false;
  return ha === hb || ha.endsWith(`.${hb}`) || hb.endsWith(`.${ha}`);
}

function resolveHref(base, href) {
  if (!href || href.startsWith("#") || href.startsWith("javascript:")) return null;
  try {
    return new URL(href, base).href.split("#")[0];
  } catch {
    return null;
  }
}

function extractEmbeddedUrls(html) {
  const raw = new Set();
  const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (next) {
    try {
      const walk = (obj) => {
        if (!obj || typeof obj !== "object") return;
        for (const v of Object.values(obj)) {
          if (typeof v === "string") {
            if (/^https?:\/\//i.test(v)) raw.add(v);
            else if (v.startsWith("/") && v.length > 2) raw.add(v);
          } else walk(v);
        }
      };
      walk(JSON.parse(next[1]));
    } catch {
      /* ignore invalid JSON */
    }
  }
  for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
    const body = m[1];
    if (body.length > 800000) continue;
    for (const u of body.matchAll(/https?:\\\/\\\/[^\s"'\\]+|https?:\/\/[^\s"'<>\\]+/g)) {
      raw.add(u[0].replace(/\\/g, ""));
    }
    for (const u of body.matchAll(/["'](\/(?:wt|api|campus|recruit|job|position|career|zhaopin)[^"']{3,120})["']/gi)) {
      raw.add(u[1]);
    }
  }
  return [...raw];
}

function extractLinks(html, baseUrl) {
  const found = new Set();
  for (const m of html.matchAll(/<a[^>]+href=["']([^"']+)["']/gi)) {
    const u = resolveHref(baseUrl, m[1]);
    if (u) found.add(u);
  }
  for (const m of html.matchAll(/href:\s*["']([^"']+)["']/gi)) {
    const u = resolveHref(baseUrl, m[1]);
    if (u) found.add(u);
  }
  for (const raw of extractEmbeddedUrls(html)) {
    const u = resolveHref(baseUrl, raw);
    if (u) found.add(u);
  }
  for (const m of html.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
    const cleaned = m[0].replace(/[),.;]+$/, "");
    if (JOB_LINK.test(cleaned)) found.add(cleaned.split("#")[0]);
  }
  return [...found];
}

function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function pickTitle(html, text) {
  const og = html.match(/property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
  if (og?.[1]) return og[1].trim();
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  if (h1?.[1]) return stripTags(h1[1]).split("\n")[0].trim();
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (t?.[1]) return t[1].replace(/\s*[-|–].*$/, "").trim();
  const line = text.split("\n").map((l) => l.trim()).find((l) => l.length >= 4 && l.length <= 80);
  return line ?? "招聘岗位";
}

function splitDutyRequire(text) {
  const m = text.match(/(任职(?:要求|资格)|职位要求|岗位要求|任职要求)[：:\s]/i);
  if (!m || m.index == null) return { duty: text.trim(), require: "" };
  const duty = text.slice(0, m.index).replace(/^(工作|岗位)职责[：:\s]*/i, "").trim();
  const require = text.slice(m.index + m[0].length).trim();
  return { duty, require };
}

function extractJobFromPage(html, url) {
  const text = stripTags(html);
  if (text.length < 80) return null;
  if (!JOB_PAGE.test(text) && !/工程师|专员|实习|评测|测试|研发/i.test(text)) return null;

  const title = pickTitle(html, text);
  if (/首页|登录|404|not found|错误/i.test(title) && text.length < 200) return null;

  const chunk = text.length > 12000 ? text.slice(0, 12000) : text;
  const { duty, require } = splitDutyRequire(chunk);
  const body = `${duty} ${require}`.trim();
  if (body.length < 60 && !JOB_PAGE.test(text)) return null;

  return {
    title: title.slice(0, 120),
    duty: duty.slice(0, 8000),
    require: require.slice(0, 4000),
    education: "",
    directLink: url,
  };
}

function linkPriority(url) {
  let score = 0;
  if (JOB_LINK.test(url)) score += 5;
  if (/detail|jobid|jobadid|position/i.test(url)) score += 8;
  if (/campus|校招|intern|实习/i.test(url)) score += 3;
  if (SKIP_LINK.test(url)) score -= 20;
  return score;
}

function shouldFollow(url, root) {
  if (!sameSite(url, root)) return false;
  if (SKIP_LINK.test(url)) return false;
  return linkPriority(url) >= 0;
}

async function fetchHtml(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    const res = await fetch(url, { headers: UA, signal: ctrl.signal, redirect: "follow" });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.includes("text/html")) return null;
    const html = await res.text();
    return html.length > 500 ? html : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 从企业招聘官网入口 BFS 跟链，提取疑似岗位 JD。
 */
export async function crawlHtmlPortal(portalLink, { onPage } = {}) {
  const root = normalizeUrl(portalLink);
  const visited = new Set();
  const jobs = [];
  const seenJobUrl = new Set();

  /** @type {{ url: string; depth: number }[]} */
  const queue = [{ url: root, depth: 0 }];

  while (queue.length && visited.size < MAX_PAGES) {
    queue.sort((a, b) => linkPriority(b.url) - linkPriority(a.url));
    const { url, depth } = queue.shift();
    if (visited.has(url) || depth > MAX_DEPTH) continue;
    visited.add(url);

    const html = await fetchHtml(url);
    if (!html) continue;
    onPage?.(url);

    const job = extractJobFromPage(html, url);
    if (job && !seenJobUrl.has(url)) {
      seenJobUrl.add(url);
      jobs.push(job);
    }

    if (depth >= MAX_DEPTH) continue;
    for (const link of extractLinks(html, url)) {
      if (visited.has(link) || !shouldFollow(link, root)) continue;
      const pri = linkPriority(link);
      if (depth === 0 ? pri >= -5 : pri >= 2) {
        queue.push({ url: link, depth: depth + 1 });
      }
    }
  }

  return { jobs, pagesVisited: visited.size, root };
}

export function mergeJobCandidates(...lists) {
  const byKey = new Map();
  for (const list of lists) {
    for (const job of list) {
      const key = (job.directLink || job.title || "").toLowerCase();
      if (!key) continue;
      const prev = byKey.get(key);
      if (!prev || `${job.duty}${job.require}`.length > `${prev.duty}${prev.require}`.length) {
        byKey.set(key, job);
      }
    }
  }
  return [...byKey.values()];
}
