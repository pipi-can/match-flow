import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "秋招岗位收集工作流",
  description: "Inbox / Outbox 秋招校招岗位自动筛选",
};

export default function WorkflowPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
      <h1 className="mb-6 text-2xl font-semibold">工作流说明</h1>
      <article className="prose prose-neutral dark:prose-invert max-w-none space-y-6 text-sm leading-relaxed">
        <section>
          <h2 className="text-lg font-medium">1. 填写 Inbox</h2>
          <ul className="text-muted-foreground list-disc space-y-1 pl-5">
            <li>设置<strong>最早发布时间</strong>：只收集该日期及之后的新开校招</li>
            <li>粘贴<strong>简历原文</strong>，并填写目标岗位关键词（上位机 / 软件开发 / 嵌入式 Linux 等）</li>
            <li>添加一个或多个秋招汇总网站（公众号文章、飞书、Notion 等链接）</li>
            <li>保存后点击「开始扫描」（本地自动跑完全流程）</li>
          </ul>
        </section>
        <section>
          <h2 className="text-lg font-medium">2. 等待扫描完成</h2>
          <p className="text-muted-foreground">
            点击「开始扫描」后，本地会依次执行：拉取校招公告 → 进入官网读取 JD →
            按简历匹配并写入 <code>data/outbox.json</code>。Round 2 可能需数十分钟，Inbox
            页会显示进度日志。请保持 <code>npm run dev</code> 窗口不要关闭。
          </p>
        </section>
        <section>
          <h2 className="text-lg font-medium">3. 查看 Outbox</h2>
          <p className="text-muted-foreground">
            每条记录包含公司、岗位、直链、匹配度分析与来源。Agent <strong>不会</strong>替你投递简历，仅做信息收集与匹配分析。
          </p>
        </section>
        <section>
          <h2 className="text-lg font-medium">筛选规则（Agent 执行）</h2>
          <ul className="text-muted-foreground list-disc space-y-1 pl-5">
            <li>忽略发布时间早于 Inbox 中最早日期的条目</li>
            <li>重点关注计算机 / 软件 / 嵌入式 / 硬件研发等方向</li>
            <li>排除房地产、纯销售、 unrelated 行业</li>
            <li>匹配度依据 Inbox 中的技能与目标岗位关键词</li>
          </ul>
        </section>
      </article>
    </main>
  );
}
