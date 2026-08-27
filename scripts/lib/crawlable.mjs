/** 判断链接是否值得爬取（避免微信/HTML BFS 空耗） */
import { loadSiteConfig, getSiteEntry } from "./site-config.mjs";

const WECHAT = /mp\.weixin\.qq\.com|weixin\.qq\.com\/s\//i;
const ATS =
  /zhiye\.com|mokahr\.com|feishu\.cn|hotjob\.cn|beisen|niuqizp\.com|job\.chinatelecom|wecruit\.hotjob/i;
const CAREER_PATH =
  /\/(jobs?|campus|recruit|career|zhaopin|position|universities|校招|xiaoyuan)|\.jobs\.|hr\.|job\.|byd\.com|chinatelecom|wepie\.com\/jobs|jomoo\.com|zhaopin\.com/i;

export function isWeChatArticle(url) {
  return WECHAT.test(url ?? "");
}

/** 链接质量分：去重时优先保留官网/ATS，而不是微信公众号 */
export function scoreLink(url) {
  const u = (url ?? "").trim();
  if (!/^https?:\/\//i.test(u)) return -1;
  if (isWeChatArticle(u)) return 0;
  if (ATS.test(u)) return 100;
  if (CAREER_PATH.test(u)) return 80;
  return 20;
}

export function looksLikeCareerPortal(url) {
  const u = (url ?? "").toLowerCase();
  if (!u.startsWith("http")) return false;
  if (isWeChatArticle(u)) return false;
  if (ATS.test(u) || CAREER_PATH.test(u)) return true;
  return false;
}

/** 是否进入 resolvePortalJobs（非微信且像校招门户或在 site-config 中） */
export async function shouldCrawlPortal(portalLink) {
  const url = portalLink ?? "";
  if (!url.startsWith("http") || isWeChatArticle(url)) return false;
  if (looksLikeCareerPortal(url)) return true;
  try {
    const config = await loadSiteConfig();
    const { entry, resolvedLink } = getSiteEntry(url, config);
    if (entry) return true;
    if (resolvedLink !== url && looksLikeCareerPortal(resolvedLink)) return true;
  } catch {
    /* ignore */
  }
  return false;
}
