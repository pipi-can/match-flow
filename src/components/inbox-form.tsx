import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  addSiteAction,
  removeSiteAction,
  saveInboxAction,
  startWorkflowAction,
} from "@/app/actions/inbox";
import type { InboxData } from "@/lib/types";

const statusLabels: Record<InboxData["workflowStatus"], string> = {
  idle: "待启动",
  requested: "已请求，等待 Agent 开始",
  running: "扫描进行中",
  completed: "本轮扫描已完成",
};

interface InboxFormProps {
  inbox: InboxData;
  saved?: boolean;
  started?: boolean;
  error?: string;
}

const errorMessages: Record<string, string> = {
  earliest: "请先设置最早发布时间",
  sites: "请至少添加一个求职收集网站",
};

export function InboxForm({ inbox, saved, started, error }: InboxFormProps) {
  const siteIds = inbox.sites.map((s) => s.id).join(",");

  return (
    <div className="space-y-6">
      <Alert>
        <AlertTitle>使用方式</AlertTitle>
        <AlertDescription>
          填写简历信息与收集网站后保存，点击「标记开始扫描」，然后在 Cursor
          对话中发送「开始」。Agent 会逐个网站浏览，筛选计算机相关校招岗位，将匹配结果写入
          Outbox。Agent 不会替你投递简历。
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">工作流：{statusLabels[inbox.workflowStatus]}</Badge>
        {inbox.requestedAt && (
          <span className="text-muted-foreground text-xs">
            请求时间：{new Date(inbox.requestedAt).toLocaleString("zh-CN")}
          </span>
        )}
      </div>

      <form action={saveInboxAction} className="space-y-6">
        <input type="hidden" name="siteIds" value={siteIds} />

        <Card>
          <CardHeader>
            <CardTitle>筛选条件</CardTitle>
            <CardDescription>
              只收集该日期及之后发布的校招岗位（含当天）
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="max-w-xs space-y-2">
              <Label htmlFor="earliestDate">最早发布时间</Label>
              <Input
                id="earliestDate"
                name="earliestPublishDate"
                type="date"
                defaultValue={inbox.earliestPublishDate}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>我的简历</CardTitle>
            <CardDescription>
              直接粘贴简历原文即可，Agent 会据此分析岗位匹配度
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="rawText">简历原文</Label>
              <Textarea
                id="rawText"
                name="rawText"
                placeholder={
                  "直接粘贴你的完整简历，例如：\n\n张三 | 本科 | 计算机科学与技术\n\n技能：C/C++、Qt、Linux、嵌入式开发、Python"
                }
                rows={14}
                className="font-mono text-sm leading-relaxed"
                defaultValue={inbox.resume.rawText}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="targetRoles">目标岗位关键词</Label>
              <Input
                id="targetRoles"
                name="targetRoles"
                placeholder="上位机, 软件开发, 嵌入式Linux应用"
                defaultValue={inbox.resume.targetRoles}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">其他说明（可选）</Label>
              <Textarea
                id="notes"
                name="notes"
                rows={2}
                placeholder="例：排除销售岗；优先江浙沪"
                defaultValue={inbox.resume.notes}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4">
            <div>
              <CardTitle>秋招收集网站</CardTitle>
              <CardDescription>
                可添加多个，Agent 会按顺序逐个处理
              </CardDescription>
            </div>
            <Button type="submit" formAction={addSiteAction} variant="outline" size="sm">
              添加网站
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {inbox.sites.length === 0 && (
              <p className="text-muted-foreground text-sm">
                还没有网站。点击右上角「添加网站」填入校招汇总表链接。
              </p>
            )}
            {inbox.sites.map((site) => (
              <div key={site.id} className="space-y-3 rounded-lg border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="secondary">
                    {site.status === "pending" && "待处理"}
                    {site.status === "processing" && "处理中"}
                    {site.status === "done" && "已完成"}
                    {site.status === "error" && "出错"}
                  </Badge>
                  <Button
                    type="submit"
                    formAction={removeSiteAction}
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                  >
                    <input type="hidden" name="removeSiteId" value={site.id} />
                    删除
                  </Button>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor={`site-${site.id}-name`}>网站名称</Label>
                    <Input
                      id={`site-${site.id}-name`}
                      name={`site-${site.id}-name`}
                      placeholder="例：2026秋招汇总表"
                      defaultValue={site.name}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`site-${site.id}-url`}>链接 URL</Label>
                    <Input
                      id={`site-${site.id}-url`}
                      name={`site-${site.id}-url`}
                      placeholder="https://..."
                      defaultValue={site.url}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`site-${site.id}-notes`}>备注（可选）</Label>
                  <Input
                    id={`site-${site.id}-notes`}
                    name={`site-${site.id}-notes`}
                    placeholder="例：飞书文档 / 公众号文章"
                    defaultValue={site.notes}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {saved && (
          <Alert>
            <AlertDescription>已保存</AlertDescription>
          </Alert>
        )}
        {started && (
          <Alert>
            <AlertDescription>
              已标记为待扫描。请在对话中发送「开始」让 Agent 执行岗位收集。
            </AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessages[error] ?? error}</AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap gap-3">
          <Button type="submit">保存 Inbox</Button>
          <Button type="submit" formAction={startWorkflowAction}>
            标记开始扫描
          </Button>
        </div>
      </form>
    </div>
  );
}
