/**
 * 第二层：Playwright 浏览器自动化 + 路由拦截 JSON API
 */
import { normalizeUrl } from "./portal-crawl.mjs";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

const API_URL =
  /\/api\/(?:Jobad|Position|RecruitmentPortal|outer\/ats-apply|jobs|job|position|recruit|campus)/i;
const JOB_JSON_KEY = /job|position|duty|require|title|jobAd|JobAd/i;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function stripHtml(html) {
  if (!html) return "";
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function splitDutyRequire(text) {
  const m = text.match(/(任职(?:要求|资格)|职位要求|岗位要求|任职要求)[：:\s]/i);
  if (!m || m.index == null) return { duty: text.trim(), require: "" };
  return {
    duty: text.slice(0, m.index).replace(/^(工作|岗位)职责[：:\s]*/i, "").trim(),
    require: text.slice(m.index + m[0].length).trim(),
  };
}

function walkJson(obj, out, depth = 0) {
  if (!obj || depth > 12) return;
  if (Array.isArray(obj)) {
    for (const item of obj) walkJson(item, out, depth + 1);
    return;
  }
  if (typeof obj !== "object") return;

  const title =
    obj.JobAdName ?? obj.jobAdName ?? obj.PositionName ?? obj.positionName ?? obj.title ?? obj.name;
  const duty = obj.Duty ?? obj.duty ?? obj.jobDescription ?? obj.description ?? "";
  const require = obj.Require ?? obj.require ?? obj.qualification ?? "";
  const id = obj.Id ?? obj.id ?? obj.PositionId ?? obj.positionId ?? obj.jobId;
  const jobAdId = obj.JobAdId ?? obj.jobAdId;

  if (title && (duty || require || /工程师|测试|评测|实习|专员/i.test(String(title)))) {
    const { duty: d, require: r } =
      typeof duty === "string" && duty.includes("<")
        ? splitDutyRequire(stripHtml(duty))
        : { duty: String(duty), require: String(require) };
    out.push({
      id: id ?? jobAdId ?? title,
      title: String(title).slice(0, 120),
      duty: d.slice(0, 8000),
      require: (r || String(require)).slice(0, 4000),
      education: obj.Degree ?? obj.degree ?? obj.education ?? "",
    });
  }

  for (const v of Object.values(obj)) {
    if (v && typeof v === "object") walkJson(v, out, depth + 1);
  }
}

function extractJobsFromJson(payload) {
  const jobs = [];
  walkJson(payload, jobs);
  const byTitle = new Map();
  for (const j of jobs) {
    const key = j.title.toLowerCase();
    const prev = byTitle.get(key);
    if (!prev || `${j.duty}${j.require}`.length > `${prev.duty}${prev.require}`.length) {
      byTitle.set(key, j);
    }
  }
  return [...byTitle.values()];
}

function buildTargetUrl(portalLink, entry) {
  const base = normalizeUrl(portalLink);
  if (entry?.listPath) {
    try {
      return new URL(entry.listPath, base).href;
    } catch {
      return base;
    }
  }
  return base;
}

/**
 * Playwright 打开门户，拦截 XHR/Fetch JSON，并尝试 DOM 提取岗位列表。
 */
export async function crawlBrowserPortal(portalLink, entry = null, opts = {}) {
  const delayMs = opts.requestDelayMs ?? 2000;
  const timeoutMs = opts.browserTimeoutMs ?? 25000;
  const targetUrl = buildTargetUrl(portalLink, entry);

  let playwright;
  try {
    playwright = await import("playwright");
  } catch {
    return { jobs: [], apiHits: 0, domHits: 0, error: "playwright-not-installed" };
  }

  const apiJobs = [];
  const seenApi = new Set();

  try {
    const browser = await playwright.chromium.launch({ headless: true });
    const context = await browser.newContext({ userAgent: UA, locale: "zh-CN" });
    const page = await context.newPage();

    page.on("response", async (response) => {
      const url = response.url();
      if (!API_URL.test(url) && !/job|position/i.test(url)) return;
      const ct = response.headers()["content-type"] ?? "";
      if (!ct.includes("json") && !url.includes("/api/")) return;
      try {
        const json = await response.json();
        for (const j of extractJobsFromJson(json)) {
          const key = `${j.title}|${j.id}`;
          if (seenApi.has(key)) continue;
          seenApi.add(key);
          apiJobs.push({ ...j, directLink: url });
        }
      } catch {
        /* 非 JSON */
      }
    });

    await page.goto(targetUrl, { waitUntil: "networkidle", timeout: timeoutMs });
    await sleep(delayMs);

    const waitSel =
      entry?.waitSelector ??
      ".job-list-item, [class*='job-list'], [class*='position'], [class*='JobItem'], [class*='recruit']";
    try {
      await page.waitForSelector(waitSel, { timeout: 8000 });
    } catch {
      /* SPA 可能无通用选择器 */
    }

    const domJobs = await page.evaluate(() => {
      const selectors = [
        ".job-list-item",
        "[class*='job-list'] li",
        "[class*='position-item']",
        "[class*='JobItem']",
        "[class*='recruit'] tr",
        "a[href*='job']",
        "a[href*='position']",
      ];
      const items = new Set();
      for (const sel of selectors) {
        for (const el of document.querySelectorAll(sel)) items.add(el);
      }
      return Array.from(items)
        .slice(0, 80)
        .map((el) => {
          const link = el.querySelector("a[href]") ?? (el.matches("a[href]") ? el : null);
          const titleEl =
            el.querySelector(".title, .job-name, [class*='title'], [class*='name'], h3, h4") ?? link;
          const locEl = el.querySelector(".location, .city, [class*='loc']");
      const title = titleEl?.innerText?.trim().replace(/\s*\n?\s*置顶\s*$/i, "").replace(/\n+/g, " ") ?? "";
          const location = locEl?.innerText?.trim() ?? "";
          const href = link?.href ?? "";
          if (!title || title.length < 3) return null;
          return { title, location, directLink: href };
        })
        .filter(Boolean);
    });

    await browser.close();

    const domMapped = domJobs.map((j) => ({
      title: j.title,
      duty: j.location ? `地点：${j.location}` : "",
      require: "",
      education: "",
      directLink: j.directLink || targetUrl,
    }));

    return {
      jobs: [...apiJobs, ...domMapped],
      apiHits: apiJobs.length,
      domHits: domMapped.length,
      targetUrl,
    };
  } catch (e) {
    return { jobs: [], apiHits: 0, domHits: 0, error: e.message };
  }
}

export function isBrowserAvailable() {
  return import("playwright").then(() => true).catch(() => false);
}
