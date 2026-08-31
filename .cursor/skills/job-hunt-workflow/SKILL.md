---
name: job-hunt-workflow
description: 秋招岗位收集工作流。汇总表仅按日期拉全量 URL，进官网读完全部 JD 后再匹配，避免漏公司。绝不代为投递简历。
---

# 秋招岗位收集工作流

## 触发条件

用户在 Web Inbox 填写信息并点击「标记开始扫描」，或在对话中说 **「开始」** / **「start」**。

## 第一步：读取 Inbox

读取 `data/inbox.json`，确认：

- `earliestPublishDate`：只处理 **≥ 该日期** 发布的校招/岗位
- `latestPublishDate`：只处理 **≤ 该日期** 发布的校招/岗位（与最早日期构成闭区间）
- `resume.rawText`：用户粘贴的完整简历原文 — 用于匹配度分析
- `resume.targetRoles`：目标岗位关键词
- `resume.notes`：其他筛选说明（可选）
- `sites[]`：待处理的收集网站列表（按顺序逐个处理）
- `workflowStatus` 应为 `requested` 或用户刚说开始

执行：

```bash
node scripts/update-inbox-status.mjs running
```

**换简历 / 换目标岗位时必须先读 Inbox，并清空旧 Outbox**（旧结果是上一份简历的，不能复用）：

```bash
node scripts/clear-outbox.mjs
```

扫描前确认 `resume.rawText` 与 `resume.targetRoles` 与当前用户一致；筛选关键词必须从 Inbox 动态提取，**禁止**写死「嵌入式」等固定方向。

```bash
node scripts/scan-sources.mjs   # 仅日期过滤，拉取全部公告 URL
```

## 第二步：逐个处理收集网站

对每个 `status !== 'done'` 的 site：

1. `node scripts/update-site-status.mjs <siteId> processing`
2. 调用汇总 API，**仅按 `earliestPublishDate` ~ `latestPublishDate` 日期区间过滤**，不做 textMatch / 关键词筛选
3. 将 ≥ 日期的**全部**公告 URL 写入 `scan-candidates.json`（含微信文章链接）
4. `node scripts/import-candidates.mjs` — 仅提示队列数量，**不写入 Outbox**

**原则：汇总表阶段不漏公司；Outbox 只存二次解析 ≥60 分的岗位。**

## 第三步：二次解析（读完全部 JD 后再匹配）

```bash
node scripts/resolve-position-links.mjs
```

- 读取 `scan-candidates.json` 队列，逐家进入官网
- **先查本地缓存** `data/portal-cache/{host}.json`（7 天有效，含全量 JD）
- 无缓存则爬取并写入缓存，再与简历打分
- **仅 ≥60 分写入 Outbox**；0 分或未匹配的不入库

### 门户缓存

| 规则 | 说明 |
|------|------|
| 路径 | `data/portal-cache/` 按官网 host 存 JSON |
| 内容 | 该门户全部在招岗位 + 完整 JD |
| TTL | **7 天**，过期自动删除后重新爬取 |
| 完整性 | 每条岗位须有 title 且 JD 正文足够长才写入缓存 |

## 第四步：写入 Outbox（由脚本自动完成）

匹配岗位字段见 `MatchedJob` 结构；`matchScore` ≥60 才保留。

对 Outbox 中 `directLink` 仅为**校招门户**的条目，按**分层策略**进入官网拉取完整 JD：

```bash
node scripts/resolve-position-links.mjs
```

### 分层爬取策略（`scripts/lib/portal-resolver.mjs`）

| 层级 | 手段 | 适用场景 |
|------|------|----------|
| **1. API 优先** | 北森 `JobAd`/`Position` API、Moka `/api/outer/ats-apply/*` | zhiye.com、mokahr.com 等 |
| **2. 浏览器自动化** | Playwright + 路由拦截 JSON + DOM 提取 | SPA（vivo/海康/大华/hotjob 等） |
| **3. HTML 跟链** | BFS 读源码、提取 JD | API/浏览器均无结果时的兜底 |

站点配置见 `scripts/lib/site-config.json`（门户别名、是否启用浏览器层等）。例如 `hr.vivo.com` 会别名到 `vivocareer.zhiye.com` 再调北森 API。

无法解析或无 ≥60 分岗位的条目从 Outbox 移除（汇总表已记录在 scan-candidates.json）。

## 第五步：更新状态

- 每个 site 完成后：`node scripts/update-site-status.mjs <siteId> done`
- 出错：`node scripts/update-site-status.mjs <siteId> error <原因>`
- 全部完成后：`node scripts/update-inbox-status.mjs completed`

## 第六步：向用户汇报

汇总：处理了几个网站、新增多少条匹配岗位、推荐优先查看的高匹配度条目（含直链）。提醒用户到 Outbox 页面查看详情。

## 多网站

按 `sites` 数组顺序处理，不要并行混用导致遗漏。前一个 `done` 后再开始下一个。
