/** 判断链接是具体岗位页还是校招列表/门户首页 */
export function classifyApplyLink(url: string): "position" | "portal" {
  const u = url.toLowerCase();
  if (
    /niuqizp\.com\/job-|campus-recruitment\/[^/]+\/\d+\?jobid=|\/job\/[a-z0-9_-]+|campus-recruitment\/[^/]+\/\d+\/job\/|\/jobs\/\d|jobid=|positionid=|position\/\d|campus_apply\/[^/]+\/\d+|\/recruit\/position\/|detail\?jobadid=/i.test(
      u,
    )
  ) {
    return "position";
  }
  return "portal";
}

export function applyLinkLabel(url: string) {
  return classifyApplyLink(url) === "position" ? "岗位直链" : "校招入口";
}

/** 门户链接时在官网内建议搜索的关键词（取自岗位标题） */
export function portalSearchHint(title: string) {
  const cleaned = title
    .replace(/（.*?）|\(.*?\)|2027.*|全球.*|校招.*|正式启动.*|秋招.*/g, "")
    .split(/[/、|·]/)[0]
    .trim();
  return cleaned.slice(0, 24) || "见岗位名称";
}
