# 秋招岗位收集工作流

基于 Inbox / Outbox 的秋招校招岗位筛选工具。你在 Web 界面录入简历与收集网站，Cursor Agent 按你的最早发布时间逐个网站浏览，将匹配的计算机相关岗位写入 Outbox。

**Agent 只收集与分析，不会替你投递简历。**

## 快速开始

```bash
npm install
npm run dev
```

浏览器打开 [http://127.0.0.1:43123](http://127.0.0.1:43123)（开发服务器端口见下方）。

### 1. 填写 Inbox

- **最早发布时间**：只关心该日期及之后的新开校招
- **简历原文**：直接粘贴完整简历
- **目标岗位关键词**：如上位机、软件开发、嵌入式 Linux
- **收集网站**：秋招汇总表链接（公众号文章、飞书、Notion 等），可多个

保存后点击 **「标记开始扫描」**。

### 2. 在 Cursor 对话中说「开始」

Agent 会：

1. 读取 `data/inbox.json`
2. 逐个访问收集网站
3. 跟进招聘公告链接 / 二维码后的校招官网
4. 筛选计算机方向、匹配度较高的岗位
5. 写入 `data/outbox.json`

### 3. 查看 Outbox

在 Web 界面 **Outbox** 标签页查看匹配岗位、直链与匹配度分析。

## 数据文件

| 文件 | 说明 |
|------|------|
| `data/inbox.json` | 简历、最早日期、收集网站、工作流状态 |
| `data/outbox.json` | Agent 写入的匹配岗位列表 |

## Agent 辅助脚本

```bash
node scripts/update-inbox-status.mjs running
node scripts/update-site-status.mjs <siteId> processing
node scripts/scan-sources.mjs          # Round 1：仅日期过滤 → scan-candidates.json
node scripts/import-candidates.mjs     # 查看队列（不写 Outbox）
node scripts/resolve-position-links.mjs # Round 2：缓存 + 读 JD，≥60 分 → Outbox
node scripts/update-site-status.mjs <siteId> done
node scripts/update-inbox-status.mjs completed
```

详细流程见 [.cursor/skills/job-hunt-workflow/SKILL.md](.cursor/skills/job-hunt-workflow/SKILL.md)。

### 二次解析分层策略

站点配置：`scripts/lib/site-config.json`（门户别名、是否启用浏览器层）

| 层级 | 实现 | 说明 |
|------|------|------|
| 1 API | `portal-crawl.mjs` | 北森 JobAd/Position、Moka 详情 API |
| 2 浏览器 | `portal-browser-crawl.mjs` | Playwright 拦截 XHR + DOM 提取（SPA） |
| 3 HTML | `portal-html-crawl.mjs` | 源码 BFS 跟链兜底 |
| 缓存 | `portal-cache.mjs` | 7 天内复用全量 JD，过期删除 |

## 技术栈

Next.js 16 · TypeScript · Tailwind CSS · shadcn/ui · 本地 JSON 存储
