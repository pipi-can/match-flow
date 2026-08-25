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

## 第二步：逐个处理收集网站

对每个 `status !== 'done'` 的 site：

1. `node scripts/update-site-status.mjs <siteId> processing`
2. 读取汇总数据。**不要**只对首页做 `WebFetch`/curl — 下列站点是 SPA，静态 HTML 里没有表格数据。

   | 网站 | 正确数据源 | 说明 |
   |------|-----------|------|
   | **今日校招** `hahazhao.com` | `GET https://hahazhao.com/v1/recruitment/?page=1&page_size=20` | 无需登录，返回 JSON（`count`/`results[]`，含 `company_name`、`apply_link`、`publish_date`、`work_location`） |
   | **offer星球** `offer.gfjianli.com` | `GET https://api.gfjianli.com/api/c/resume/campusRecruitment?pageNum=1&pageSize=100` | 无需 Token，GET 即可；`referralMethod` 为公告链接，`positions`/`workLocation` 用于初筛 |
   | **牛企直聘** | 浏览器打开 `site.url` 或页面内嵌数据 | 表格在页面 SSR/内嵌 JSON 中 |

   其他未知站点：优先用浏览器 DevTools 找 XHR/fetch 接口，再调 API；仍不行再用浏览器自动化。
3. 解析汇总表中的公司条目
3. **日期过滤**：跳过发布/更新日期早于 `earliestPublishDate` 的条目
4. **行业过滤**：重点关注计算机、软件、互联网、半导体、硬件研发、嵌入式、自动化等；**跳过**房地产、纯销售、 unrelated 行业
5. 对每个符合条件的公司，跟进其招聘公告：
   - 若是 **直链**：进入校招官网/招聘页
   - 若是 **微信公众号文章**：打开文章，找内嵌链接或二维码指向的官网
   - 若是 **二维码**：解码或从文章正文中找到等价 URL 后进入官网
6. 在官网查找 **开启/发布日期 ≥ earliestPublishDate** 且在招的校招岗位
7. 阅读 JD，与 `resume.rawText` 及 `resume.targetRoles` 比对
8. **直链规则**：`directLink` 必须是企业官方网申/投递页（校招官网、Moka、北森、企业 career 站等）；`sourceUrl` 才填牛企直聘等汇总表的公告页。若公告只有二维码，需解析出等价官方 URL 后再写入。

### 匹配度标准（示例）

| 岗位类型 | 通常匹配 |
|---------|---------|
| 上位机开发、Qt、C# WPF | 高 |
| 软件开发、后端/客户端、Java/C++/Go | 高 |
| 嵌入式 Linux 应用、BSP、驱动 | 高 |
| 测试开发、运维开发（有编程要求） | 中 |
| 纯硬件 EE 无软件 | 低 |
| 销售、管培、行政 | 排除 |

匹配度 `matchScore`：0–100，≥60 才写入 Outbox。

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

## 第四步：更新状态

- 每个 site 完成后：`node scripts/update-site-status.mjs <siteId> done`
- 出错：`node scripts/update-site-status.mjs <siteId> error <原因>`
- 全部完成后：`node scripts/update-inbox-status.mjs completed`

## 第五步：向用户汇报

汇总：处理了几个网站、新增多少条匹配岗位、推荐优先查看的高匹配度条目（含直链）。提醒用户到 Outbox 页面查看详情。

## 多网站

按 `sites` 数组顺序处理，不要并行混用导致遗漏。前一个 `done` 后再开始下一个。
