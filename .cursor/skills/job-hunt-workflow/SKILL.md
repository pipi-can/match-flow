---
name: job-hunt-workflow
description: 秋招岗位收集工作流。当用户在 Inbox 填写简历与收集网站并说「开始」时，读取 data/inbox.json，逐个网站浏览校招公告，筛选计算机相关岗位，将匹配结果写入 data/outbox.json。绝不代为投递简历。
---

# 秋招岗位收集工作流

## 触发条件

用户在 Web Inbox 填写信息并点击「标记开始扫描」，或在对话中说 **「开始」** / **「start」**。

## 第一步：读取 Inbox

读取 `data/inbox.json`，确认：

- `earliestPublishDate`：只处理 **≥ 该日期** 发布的校招/岗位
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
node scripts/scan-sources.mjs   # 已按 inbox 动态匹配
```

## 第二步：逐个处理收集网站

对每个 `status !== 'done'` 的 site：

1. `node scripts/update-site-status.mjs <siteId> processing`
2. 读取汇总数据。**不要**只对首页做 `WebFetch`/curl — 下列站点是 SPA，静态 HTML 里没有表格数据。

   | 网站 | 正确数据源 | 说明 |
   |------|-----------|------|
   | **今日校招** `hahazhao.com` | `GET https://hahazhao.com/v1/recruitment/?page=1&page_size=20` | 无需登录，返回 JSON（`count`/`results[]`）。浏览器 DevTools 可能显示 `/x/1/` 路径，但 curl 实测可用的是 `/v1/` |
   | **offer星球** `offer.gfjianli.com` | `GET https://api.gfjianli.com/api/c/resume/campusRecruitment?pageNum=1&pageSize=100` | 无需 Token，GET 即可。DevTools 可能显示 `/c1/` 路径（需 Token），匿名抓取用 `/c/` |
   | **牛企直聘** | 浏览器打开 `site.url` 或页面内嵌数据 | 表格在页面 SSR/内嵌 JSON 中 |

   其他未知站点：优先用浏览器 DevTools 找 XHR/fetch 接口，再调 API；仍不行再用浏览器自动化。
3. 解析汇总表中的公司条目
3. **日期过滤**：跳过发布/更新日期早于 `earliestPublishDate` 的条目
4. **行业过滤**：根据 `resume.targetRoles` 与 `resume.rawText` 判断主方向（如图像/IQ 评测、嵌入式、软件开发），只保留相关岗位；**跳过**房地产、纯销售等无关行业
5. 对每个符合条件的公司，跟进其招聘公告：
   - 若是 **直链**：进入校招官网/招聘页
   - 若是 **微信公众号文章**：打开文章，找内嵌链接或二维码指向的官网
   - 若是 **二维码**：解码或从文章正文中找到等价 URL 后进入官网
6. **进入官网后不要停在首页**：点进校招/社招/实习生等卡片或列表入口，逐条打开岗位详情页
7. **阅读完整 JD**（职责 + 任职要求），与 `resume.rawText` 及 `resume.targetRoles` 比对
8. 在官网查找 **开启/发布日期 ≥ earliestPublishDate** 且在招的校招岗位
9. **直链规则**：
   - `directLink` 优先填**具体岗位**投递页（能一点就开 JD/投递的那条）
   - 汇总表只有公司校招首页时，填门户链接，并在 `matchAnalysis` 注明「进官网搜索：XXX」
   - 只有牛企直聘等源带 `job-xxx` 条目页时，才容易拿到岗位级链接；offer星球/今日校招 API 通常只有公司入口
   - `sourceUrl` 填收集网站公告页，与 `directLink` 分开

### 匹配度标准（按 Inbox 主方向调整）

| 主方向（来自简历） | 高匹配岗位示例 |
|-------------------|----------------|
| 图像 / IQ / 影像评测 | 图像评测、Camera/IQ 测试、ISP 验证、光学测试、画质工程师 |
| 上位机 / Qt / 工控 | 上位机开发、Qt、C# WPF、工业软件 |
| 嵌入式 Linux | 嵌入式软件、BSP、驱动、Linux 应用 |
| 通用软件开发 | 后端/客户端、Java/C++/Go |

匹配度 `matchScore`：0–100，≥60 才写入 Outbox；`matchAnalysis` 必须引用**当前**简历中的具体经历，不得复制上一份用户的分析。

**学历过滤**：从 `resume.rawText` 推断最高学历（本科/硕士等）。岗位 JD 或标题明确要求更高学历（如「光学评测-硕士」「硕士及以上学历」）时，**不写入 Outbox**。

## 第三步：写入 Outbox

每条匹配岗位字段（`MatchedJob`）：

```json
{
  "id": "<uuid>",
  "company": "公司名",
  "title": "岗位名称",
  "directLink": "岗位或投递页直链（必须为企业官方校招/网申系统，如 zhiye.com、hotjob.cn、career.xx.com；禁止填牛企直聘链接）",
  "publishDate": "YYYY-MM-DD",
  "matchScore": 85,
  "matchAnalysis": "2-4 句：为何匹配/不匹配要点",
  "sourceSiteId": "<inbox site id>",
  "sourceSiteName": "收集网站名称",
  "sourceUrl": "来源公告 URL（牛企直聘等收集网站的条目页，与 directLink 分开）",
  "location": "城市（可选）",
  "department": "部门（可选）",
  "createdAt": "<ISO>",
  "status": "new"
}
```

写入方式（任选）：

```bash
node scripts/add-job.mjs '{"company":"...","title":"...", ...}'
```

或 `POST /api/outbox` with `{ "action": "add", "job": {...} }`

**禁止**：点击投递、填写申请表、代用户登录任何招聘系统。

## 第四步：二次解析（岗位直链）

对 Outbox 中 `directLink` 仅为**校招门户**的条目，**进入官网各招聘入口卡片/频道**，拉取**完整 JD** 后比对：

```bash
node scripts/resolve-position-links.mjs
```

脚本行为（`scripts/lib/portal-crawl.mjs` + `resolve-position-links.mjs`）：

1. 读取 `data/inbox.json` 简历画像
2. **进入官网**，不要停在首页：
   - 解析北森 `BSGlobal`，识别 `/campus/jobs`、`/social/jobs`、`/intern/jobs` 等可进入入口
   - Moka `su` 短链跟随跳转，解析 `orgId/siteId`
3. **拉取在招岗位列表**，对每条候选：
   - **北森 zhiye**：列表含 Duty/Require；不完整则 `GetJobAdInfo` 补全
   - **Moka**：列表无完整描述，**必须**调 `/api/outer/ats-apply/website/job` 读完整 JD（含任职要求）
4. 用**完整**标题+职责+要求与简历关键词打分，选最佳岗位
5. 更新 `title`、`directLink`（岗位页 UUID / Moka `?jobId=#/job/`）、`portalLink`、`matchScore`、`matchAnalysis`

无法 API 拉取的站点保留门户链接，并在 `matchAnalysis` 注明需站内搜索。

## 第五步：更新状态

- 每个 site 完成后：`node scripts/update-site-status.mjs <siteId> done`
- 出错：`node scripts/update-site-status.mjs <siteId> error <原因>`
- 全部完成后：`node scripts/update-inbox-status.mjs completed`

## 第六步：向用户汇报

汇总：处理了几个网站、新增多少条匹配岗位、推荐优先查看的高匹配度条目（含直链）。提醒用户到 Outbox 页面查看详情。

## 多网站

按 `sites` 数组顺序处理，不要并行混用导致遗漏。前一个 `done` 后再开始下一个。
