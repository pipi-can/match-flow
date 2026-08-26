import type { MatchedJob } from "@/lib/types";
import { formatZhDateTime } from "@/lib/format-datetime";
import { applyLinkLabel, classifyApplyLink, portalSearchHint } from "@/lib/apply-link";

function escapeMd(text: string) {
  return text.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

/** 将 Outbox 岗位列表转为 Markdown（每条一张卡片） */
export function jobsToMarkdown(jobs: MatchedJob[]) {
  const sorted = [...jobs].sort((a, b) => b.matchScore - a.matchScore);
  const exportedAt = formatZhDateTime(new Date().toISOString());

  const header = [
    "# 秋招匹配岗位投递清单",
    "",
    `- 导出时间：${exportedAt}`,
    `- 岗位数量：${sorted.length}`,
    "",
    "> 以下按匹配度从高到低排列。`校招入口` 为企业网申首页（需在站内选具体岗位）；若有 `岗位直链` 则可直接投递。",
    "",
  ].join("\n");

  const cards = sorted.map((job, i) => {
    const linkKind = classifyApplyLink(job.directLink);
    const linkLabel = applyLinkLabel(job.directLink);
    const lines = [
      "---",
      "",
      `## ${i + 1}. ${job.company} · 匹配度 ${job.matchScore}%`,
      "",
      `| 字段 | 内容 |`,
      `| --- | --- |`,
      `| **岗位** | ${escapeMd(job.title)} |`,
      `| **公司** | ${escapeMd(job.company)} |`,
      job.location ? `| **地点** | ${escapeMd(job.location)} |` : "",
      job.department ? `| **部门/方向** | ${escapeMd(job.department)} |` : "",
      job.publishDate ? `| **发布日期** | ${job.publishDate} |` : "",
      `| **匹配度** | ${job.matchScore}% |`,
      `| **${linkLabel}** | [打开链接](${job.directLink}) |`,
      `| **链接地址** | \`${job.directLink}\` |`,
      ...(job.portalLink
        ? [
            `| **校招入口** | [企业网申首页](${job.portalLink}) |`,
            `| **入口地址** | \`${job.portalLink}\` |`,
          ]
        : []),
      ...(linkKind === "portal"
        ? [`| **官网搜岗** | 进入后搜索：${escapeMd(portalSearchHint(job.title))} |`]
        : []),
      `| **来源公告** | [查看原文](${job.sourceUrl}) |`,
      `| **收集网站** | ${escapeMd(job.sourceSiteName)} |`,
      `| **匹配分析** | ${escapeMd(job.matchAnalysis)} |`,
      "",
    ];
    return lines.filter(Boolean).join("\n");
  });

  return `${header}${cards.join("\n")}\n`;
}

export function defaultExportFilename() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `秋招投递清单-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.md`;
}
