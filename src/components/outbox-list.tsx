import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { updateJobStatusAction } from "@/app/actions/outbox";
import { OutboxExportButton } from "@/components/outbox-export-button";
import { applyLinkLabel, classifyApplyLink, portalSearchHint } from "@/lib/apply-link";
import type { MatchedJob, OutboxData } from "@/lib/types";
import { cn } from "@/lib/utils";
import Link from "next/link";

function scoreColor(score: number) {
  if (score >= 80) return "default";
  if (score >= 60) return "secondary";
  return "outline";
}

const filters: { value: "all" | MatchedJob["status"]; label: string }[] = [
  { value: "all", label: "全部" },
  { value: "new", label: "未读" },
  { value: "reviewed", label: "已阅" },
  { value: "skipped", label: "跳过" },
];

interface OutboxListProps {
  outbox: OutboxData;
  filter: "all" | MatchedJob["status"];
}

export function OutboxList({ outbox, filter }: OutboxListProps) {
  const jobs =
    filter === "all" ? outbox.jobs : outbox.jobs.filter((j) => j.status === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          共 {outbox.jobs.length} 条匹配岗位
          {outbox.updatedAt && (
            <> · 更新于 {new Date(outbox.updatedAt).toLocaleString("zh-CN")}</>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <OutboxExportButton jobs={outbox.jobs} />
          {filters.map((f) => (
            <Link
              key={f.value}
              href={f.value === "all" ? "/outbox" : `/outbox?filter=${f.value}`}
              className={cn(
                buttonVariants({
                  variant: filter === f.value ? "default" : "outline",
                  size: "sm",
                }),
              )}
            >
              {f.label}
            </Link>
          ))}
        </div>
      </div>

      {jobs.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground py-10 text-center text-sm">
            暂无匹配岗位。填写 Inbox 并发送「开始」后，Agent 会将结果写入此处。
          </CardContent>
        </Card>
      )}

      {jobs.map((job) => {
        const linkLabel = applyLinkLabel(job.directLink);
        const isPortal = classifyApplyLink(job.directLink) === "portal";
        return (
        <Card key={job.id}>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <CardTitle className="text-lg">{job.title}</CardTitle>
                <CardDescription className="mt-1">
                  {job.company}
                  {job.location && ` · ${job.location}`}
                  {job.publishDate && ` · 发布 ${job.publishDate}`}
                </CardDescription>
              </div>
              <Badge variant={scoreColor(job.matchScore)}>
                匹配度 {job.matchScore}%
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm leading-relaxed">{job.matchAnalysis}</p>
            <div className="flex flex-wrap gap-2 text-xs">
              <Badge variant="outline">{job.sourceSiteName}</Badge>
              <Badge variant="outline">
                {job.status === "new"
                  ? "未读"
                  : job.status === "reviewed"
                    ? "已阅"
                    : "跳过"}
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={job.directLink}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ size: "sm" }))}
              >
                {linkLabel}
              </a>
              {job.portalLink && !isPortal && (
                <a
                  href={job.portalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
                >
                  校招入口
                </a>
              )}
              {isPortal && (
                <span className="text-muted-foreground self-center text-xs">
                  进官网搜：{portalSearchHint(job.title)}
                </span>
              )}
              <a
                href={job.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                来源公告
              </a>
              {job.status !== "reviewed" && (
                <form action={updateJobStatusAction} className="inline">
                  <input type="hidden" name="jobId" value={job.id} />
                  <input type="hidden" name="status" value="reviewed" />
                  <input type="hidden" name="filter" value={filter} />
                  <Button type="submit" variant="ghost" size="sm">
                    标记已阅
                  </Button>
                </form>
              )}
              {job.status !== "skipped" && (
                <form action={updateJobStatusAction} className="inline">
                  <input type="hidden" name="jobId" value={job.id} />
                  <input type="hidden" name="status" value="skipped" />
                  <input type="hidden" name="filter" value={filter} />
                  <Button type="submit" variant="ghost" size="sm">
                    跳过
                  </Button>
                </form>
              )}
            </div>
          </CardContent>
        </Card>
        );
      })}
    </div>
  );
}
