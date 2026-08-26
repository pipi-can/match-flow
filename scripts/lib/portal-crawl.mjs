/**
 * 进入校招官网/网申系统，发现可进入的招聘入口，拉取完整 JD 后供匹配。
 */
import { createDecipheriv } from "crypto";

const UA = { "User-Agent": "Mozilla/5.0", Accept: "application/json" };

const MOKA_AES_IV = Buffer.from("de7c21ed8d6f50fe", "utf8");

const ZHIYE_DETAIL_FIELDS = encodeURIComponent(
  '["jobAdName","Duty","Require","Degree","LocNames","CategoryId"]',
);

export function normalizeUrl(url) {
  if (!url) return "";
  const u = url.trim();
  return u.startsWith("http") ? u : `https://${u}`;
}

export function detectPortalType(url) {
  const u = normalizeUrl(url).toLowerCase();
  if (/\.zhiye\.com/i.test(u)) return "zhiye";
  if (/mokahr\.com/i.test(u)) return "moka";
  if (/hotjob\.cn/i.test(u)) return "hotjob";
  return "unknown";
}

function decryptMokaEnvelope(envelope) {
  if (!envelope?.necromancer || typeof envelope.data !== "string") return envelope;
  const key = Buffer.from(envelope.necromancer, "utf8");
  const dec = createDecipheriv("aes-128-cbc", key, MOKA_AES_IV);
  return JSON.parse(Buffer.concat([dec.update(Buffer.from(envelope.data, "base64")), dec.final()]).toString("utf8"));
}

function unwrapMoka(envelope) {
  let current = envelope;
  for (let i = 0; i < 3; i++) {
    if (current?.necromancer && typeof current?.data === "string") {
      current = decryptMokaEnvelope(current);
      continue;
    }
    if (current?.code && current.code !== 0) return null;
    if (current?.data?.jobs) return current.data;
    if (current?.data?.id) return { job: current.data };
    if (current?.jobs) return current;
    break;
  }
  return current?.data ?? null;
}

function stripHtml(html) {
  if (!html) return "";
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function splitMokaDescription(text) {
  if (!text) return { duty: "", require: "" };
  const m = text.match(/任职要求[：:]\s*/i);
  if (!m) return { duty: text.trim(), require: "" };
  const idx = m.index ?? -1;
  if (idx < 0) return { duty: text.trim(), require: "" };
  const dutyPart = text.slice(0, idx).replace(/^工作职责[：:]\s*/i, "").trim();
  const reqPart = text.slice(idx + m[0].length).trim();
  return { duty: dutyPart, require: reqPart };
}

/** 从 HTML 提取北森 BSGlobal（portalId、Pages 等） */
export function parseBSGlobal(html) {
  const m = html.match(/var BSGlobal = (\{[\s\S]*?\});(?:\s*<\/script>|\s*$)/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

export async function fetchZhiyeBSGlobal(portalLink) {
  const base = normalizeUrl(portalLink);
  const origin = new URL(base).origin;
  for (const path of ["/campus", "/custom/campus", "/intern", ""]) {
    try {
      const res = await fetch(`${origin}${path || "/"}`, { headers: UA });
      const bg = parseBSGlobal(await res.text());
      if (bg?.PortalId) return { ...bg, origin, host: new URL(base).host };
    } catch {
      /* skip */
    }
  }
  return null;
}

/** 新版北森门户 Position API（部分站点可用） */
export async function fetchZhiyePositionList(host, portalId, opts = {}) {
  const { businessType = 2, pageSize = 50 } = opts;
  const all = [];
  const seen = new Set();

  for (let pageIndex = 1; pageIndex <= 40; pageIndex++) {
    const res = await fetch(`https://${host}/api/Position/GetPositionList`, {
      method: "POST",
      headers: { ...UA, "Content-Type": "application/json", Referer: `https://${host}/campus` },
      body: JSON.stringify({
        portalId,
        pageType: 2,
        businessType,
        pageIndex,
        pageSize,
      }),
    });
    const text = await res.text();
    if (!text.startsWith("{")) break;
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      break;
    }
    const batch = json.Data ?? json.data ?? [];
    if (!batch.length) break;

    for (const j of batch) {
      const id = j.PositionId ?? j.positionId ?? j.Id ?? j.id;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      all.push({
        id,
        jobAdId: j.JobAdId ?? j.jobAdId,
        categoryId: String(j.CategoryId ?? j.categoryId ?? "1"),
        title: j.PositionName ?? j.positionName ?? j.JobAdName ?? j.title ?? "",
        duty: j.Duty ?? j.duty ?? j.JobDescription ?? "",
        require: j.Require ?? j.require ?? j.Qualification ?? "",
        education: j.Degree ?? j.degree ?? j.Education ?? "",
      });
    }
    const total = json.Count ?? json.total;
    if (typeof total === "number" && all.length >= total) break;
    if (batch.length < pageSize) break;
  }
  return all;
}

/** 解析北森门户 BSGlobal，找出可进入的职位列表入口 */
export async function discoverZhiyeSections(portalLink) {
  const base = normalizeUrl(portalLink);
  const host = new URL(base).host;
  const origin = new URL(base).origin;
  const entryPaths = new Set(["/campus/jobs", "/intern/jobs"]);
  let portalId = null;

  for (const path of ["/campus", "/intern", "/custom/campus", ""]) {
    try {
      const res = await fetch(`${origin}${path || "/"}`, { headers: UA });
      const bg = parseBSGlobal(await res.text());
      if (!bg) continue;
      portalId = portalId ?? bg.PortalId ?? null;
      for (const p of bg.Pages ?? []) {
        if (p.PageType !== 2 && p.PageType !== 5) continue;
        const code = (p.Code ?? "").replace(/List$/i, "");
        if (!code || code === "Campus" || code === "Intern") {
          entryPaths.add(`/${code.toLowerCase()}/jobs`);
        }
        if (code === "jobs") entryPaths.add("/jobs");
      }
    } catch {
      /* 部分路径不存在，跳过 */
    }
  }

  return { host, origin, portalLink: base, entryPaths: [...entryPaths], portalId };
}

export async function fetchZhiyeJobList(host, opts = {}) {
  const { categoryId = "", keyword = "", pageSize = 20 } = opts;
  const all = [];
  const seen = new Set();
  let total = null;

  for (let page = 0; page <= 40; page++) {
    const res = await fetch(`https://${host}/api/Jobad/GetJobAdPageList`, {
      method: "POST",
      headers: { ...UA, "Content-Type": "application/json", Referer: `https://${host}/campus` },
      body: JSON.stringify({
        PageIndex: page,
        PageSize: pageSize,
        CategoryId: categoryId,
        KeyWord: keyword,
        LocationId: "",
        JobAdType: 1,
      }),
    });
    const text = await res.text();
    if (!text.startsWith("{")) break;
    const json = JSON.parse(text);
    const batch = json.Data ?? [];
    if (!batch.length) break;
    if (typeof json.Count === "number") total = json.Count;

    for (const j of batch) {
      if (j.Status != null && j.Status !== 1) continue;
      const key = j.Id || j.JobAdId;
      if (seen.has(key)) continue;
      seen.add(key);
      all.push({
        id: j.Id,
        jobAdId: j.JobAdId,
        categoryId: j.CategoryId ?? "1",
        title: j.JobAdName ?? "",
        duty: j.Duty ?? "",
        require: j.Require ?? "",
        education: j.Degree ?? "",
      });
    }
    if (total != null && all.length >= total) break;
    if (batch.length < pageSize) break;
  }
  return all;
}

export async function fetchZhiyeJobDetail(host, uuid, categoryId) {
  const url =
    `https://${host}/api/JobAd/GetJobAdInfo?jobAdId=${encodeURIComponent(uuid)}` +
    `&category=${categoryId}&displayFields=${ZHIYE_DETAIL_FIELDS}`;
  const res = await fetch(url, {
    headers: { ...UA, Referer: `https://${host}/campus/detail` },
  });
  const text = await res.text();
  if (!text.startsWith("{")) return null;
  const json = JSON.parse(text);
  if (json.Code !== 200 || !json.Data) return null;
  const d = json.Data;
  return {
    id: d.Id ?? uuid,
    jobAdId: d.JobAdId,
    categoryId: d.CategoryId ?? categoryId,
    title: d.JobAdName ?? "",
    duty: d.Duty ?? "",
    require: d.Require ?? "",
    education: d.Degree ?? "",
  };
}

/** 列表 JD 不完整时，进入详情接口补全 */
export async function enrichZhiyeJob(host, job) {
  if ((job.duty?.length ?? 0) >= 40 && (job.require?.length ?? 0) >= 20) return job;
  const detail = await fetchZhiyeJobDetail(host, job.id, job.categoryId);
  return detail ? { ...job, ...detail } : job;
}

export function zhiyeJobUrl(portalLink, job) {
  const u = new URL(normalizeUrl(portalLink));
  const base = u.origin;
  const jobKey = typeof job === "string" ? job : job.id;
  if (/\/custom\/campus/i.test(u.pathname)) {
    return `${base}/custom/campus/detail?jobAdId=${encodeURIComponent(jobKey)}`;
  }
  const categoryId = typeof job === "string" ? "1" : job.categoryId;
  const segment = categoryId === "3" ? "intern" : "campus";
  return `${base}/${segment}/detail?jobAdId=${encodeURIComponent(jobKey)}`;
}

/** 从 su 短链或 campus-recruitment 链接解析 Moka orgId/siteId */
export async function resolveMokaPortal(portalLink) {
  const url = normalizeUrl(portalLink);
  const direct = url.match(/campus-recruitment\/([^/]+)\/(\d+)/i);
  if (direct) return { orgId: direct[1], siteId: Number(direct[2]) };

  const su = url.match(/\/su\/([A-Za-z0-9]+)/);
  if (!su) return null;

  const res = await fetch(`https://app.mokahr.com/su/${su[1]}`, { redirect: "manual", headers: UA });
  const loc = res.headers.get("location") ?? "";
  const m = loc.match(/campus-recruitment\/([^/]+)\/(\d+)/i);
  if (m) return { orgId: m[1], siteId: Number(m[2]) };
  return null;
}

export async function fetchMokaJobDetail(orgId, siteId, jobId) {
  const res = await fetch("https://app.mokahr.com/api/outer/ats-apply/website/job", {
    method: "POST",
    headers: {
      ...UA,
      "Content-Type": "application/json;charset=UTF-8",
      Origin: "https://app.mokahr.com",
      Referer: `https://app.mokahr.com/campus-recruitment/${orgId}/${siteId}`,
    },
    body: JSON.stringify({ orgId, siteId, jobId, site: "campus", locale: "zh-CN" }),
  });
  const payload = unwrapMoka(await res.json());
  const j = payload?.job ?? payload;
  if (!j?.id) return null;
  const { duty, require } = splitMokaDescription(stripHtml(j.jobDescription ?? ""));
  return {
    id: j.id,
    title: j.title ?? "",
    duty,
    require,
    education: j.education ?? "",
  };
}

export async function fetchMokaJobList(orgId, siteId, { fullDetail = true, titleFilter = null } = {}) {
  const jobs = [];
  let offset = 0;

  for (let page = 0; page < 30; page++) {
    const res = await fetch("https://app.mokahr.com/api/outer/ats-apply/website/jobs/v2", {
      method: "POST",
      headers: {
        ...UA,
        "Content-Type": "application/json;charset=UTF-8",
        Origin: "https://app.mokahr.com",
        Referer: `https://app.mokahr.com/campus-recruitment/${orgId}/${siteId}`,
      },
      body: JSON.stringify({
        orgId,
        siteId,
        limit: 50,
        offset,
        needStat: true,
        site: "campus",
        locale: "zh-CN",
      }),
    });
    const payload = unwrapMoka(await res.json());
    if (!payload) break;
    const batch = payload.jobs ?? [];
    if (!batch.length) break;

    for (const j of batch) {
      if (j.status && j.status !== "open") continue;
      if (titleFilter && !titleFilter(j.title ?? "")) continue;

      if (fullDetail) {
        const detail = await fetchMokaJobDetail(orgId, siteId, j.id);
        if (detail) jobs.push(detail);
      } else {
        const { duty, require } = splitMokaDescription(stripHtml(j.jobDescription ?? ""));
        jobs.push({
          id: j.id,
          title: j.title ?? "",
          duty,
          require,
          education: j.education ?? "",
        });
      }
    }

    offset += batch.length;
    const total = payload.jobStats?.total;
    if (typeof total === "number" && offset >= total) break;
    if (batch.length < 50) break;
  }
  return jobs;
}

export function mokaJobUrl(orgId, siteId, jobId) {
  return `https://app.mokahr.com/campus-recruitment/${orgId}/${siteId}?jobId=${jobId}#/job/${jobId}`;
}

/**
 * 进入北森门户各入口，拉取全部在招岗位；JD 不完整则进详情页 API 补全。
 */
export async function crawlZhiyePortal(
  portalLink,
  { titleFilter = null, enrichIncomplete = true, portalId: configPortalId = null } = {},
) {
  const { host, entryPaths, portalId: discoveredPortalId } = await discoverZhiyeSections(portalLink);
  const portalId = configPortalId ?? discoveredPortalId;
  const seen = new Map();
  let apiLayer = "none";

  for (const categoryId of ["2", "3"]) {
    const batch = await fetchZhiyeJobList(host, { categoryId });
    if (batch.length) apiLayer = "JobAd";
    for (const j of batch) seen.set(j.id, j);
  }

  if (!seen.size) {
    const batch = await fetchZhiyeJobList(host);
    if (batch.length) apiLayer = "JobAd";
    for (const j of batch) {
      if (String(j.categoryId) === "1") continue;
      seen.set(j.id, j);
    }
  }

  if (!seen.size && portalId) {
    const posList = await fetchZhiyePositionList(host, portalId);
    if (posList.length) apiLayer = "Position";
    for (const j of posList) seen.set(j.id, j);
  }

  const jobs = [];
  for (const job of seen.values()) {
    if (titleFilter && !titleFilter(job.title)) continue;
    const full = enrichIncomplete ? await enrichZhiyeJob(host, job) : job;
    jobs.push(full);
  }

  return { type: "zhiye", host, entryPaths, portalId, jobs, apiLayer: seen.size ? apiLayer : "none" };
}

/**
 * 进入 Moka 校招页，对每个在招岗位拉取详情 JD（列表不含完整描述）。
 */
export async function crawlMokaPortal(portalLink, opts = {}) {
  const portal = await resolveMokaPortal(portalLink);
  if (!portal) return null;
  const jobs = await fetchMokaJobList(portal.orgId, portal.siteId, {
    fullDetail: true,
    ...opts,
  });
  return { ...portal, jobs };
}

export function parseZhiyeJobRef(url) {
  const m = url.match(/jobAdId=([^&#]+)/i);
  if (!m) return null;
  const raw = decodeURIComponent(m[1]);
  if (/^[0-9a-f-]{36}$/i.test(raw)) return { kind: "uuid", id: raw };
  if (/^\d+$/.test(raw)) return { kind: "numeric", id: Number(raw) };
  return null;
}

export function parseMokaJobId(url) {
  const m = url.match(/[?&]jobId=([0-9a-f-]+)/i) || url.match(/#\/job\/([0-9a-f-]+)/i) || url.match(/\/job\/([0-9a-f-]+)/i);
  return m?.[1] ?? null;
}

export function normalizeMokaDirectLink(link) {
  const legacy = link.match(
    /^(https:\/\/app\.mokahr\.com\/campus-recruitment\/([^/]+)\/(\d+))\/job\/([0-9a-f-]+)/i,
  );
  if (legacy) return mokaJobUrl(legacy[2], legacy[3], legacy[4]);
  const bare = link.match(/https:\/\/app\.mokahr\.com\/campus-recruitment\/([^/]+)\/(\d+)\?jobId=([0-9a-f-]+)/i);
  if (bare && !/#\/job\//i.test(link)) return mokaJobUrl(bare[1], bare[2], bare[3]);
  return link;
}

const ZHIYE_DETAIL_CHECK_FIELDS = encodeURIComponent('["jobAdName"]');

export async function isZhiyeDetailAvailable(host, uuid, categoryId) {
  const url =
    `https://${host}/api/JobAd/GetJobAdInfo?jobAdId=${encodeURIComponent(uuid)}` +
    `&category=${categoryId}&displayFields=${ZHIYE_DETAIL_CHECK_FIELDS}`;
  const res = await fetch(url, { headers: { ...UA, Referer: `https://${host}/campus/detail` } });
  const text = await res.text();
  if (!text.startsWith("{")) return false;
  const json = JSON.parse(text);
  return json.Code === 200 && Boolean(json.Data?.JobAdName);
}

export async function isZhiyeJobLinkOpen(portalLink, directLink) {
  const ref = parseZhiyeJobRef(directLink);
  if (!ref || ref.kind === "numeric") return false;
  let host;
  try {
    host = new URL(normalizeUrl(portalLink)).host;
  } catch {
    return false;
  }
  if (!/\.zhiye\.com$/i.test(host)) return false;
  for (const categoryId of ["1", "2", "3"]) {
    if (await isZhiyeDetailAvailable(host, ref.id, categoryId)) return true;
  }
  return false;
}

export async function isMokaJobLinkOpen(portalLink, directLink) {
  if (/\/campus-recruitment\/[^/]+\/\d+\/job\//i.test(directLink)) return false;
  const jobId = parseMokaJobId(directLink);
  if (!jobId) return false;
  const portal = await resolveMokaPortal(portalLink);
  if (!portal) return false;
  const detail = await fetchMokaJobDetail(portal.orgId, portal.siteId, jobId);
  return Boolean(detail?.title);
}

/** 粗筛：标题或摘要含目标方向关键词才拉完整 JD（Moka 每岗需额外请求） */
export function buildTitlePrefilter(profile) {
  const keys = [
    ...profile.targetTokens,
    "测试", "评测", "影像", "图像", "相机", "camera", "iq", "画质", "光学", "isp", "sensor", "模组",
  ].filter((k) => k.length >= 2);
  const res = new RegExp(keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i");
  return (title) => res.test(title);
}
