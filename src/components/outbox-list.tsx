"use client";

import { useMemo, useState, useTransition, useEffect, useRef } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { OutboxExportButton } from "@/components/outbox-export-button";
import { ClientDateTime } from "@/components/client-datetime";
import { applyLinkLabel, classifyApplyLink, portalSearchHint } from "@/lib/apply-link";
import type { MatchedJob, OutboxData } from "@/lib/types";
import { cn } from "@/lib/utils";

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
  initialFilter?: "all" | MatchedJob["status"];
  /** 切换到 Outbox Tab 时为 true，触发自动拉取最新数据 */
  active?: boolean;
}

export function OutboxList({ outbox, initialFilter = "all", active = true }: OutboxListProps) {
  const [jobs, setJobs] = useState(outbox.jobs);
  const [updatedAt, setUpdatedAt] = useState(outbox.updatedAt);
  const [filter, setFilter] = useState(initialFilter);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [, startStatusTransition] = useTransition();

  const visibleJobs = useMemo(
    () => (filter === "all" ? jobs : jobs.filter((j) => j.status === filter)),
    [jobs, filter],
  );

  async function updateStatus(jobId: string, status: MatchedJob["status"]) {
    setUpdatingId(jobId);
    const prev = jobs;
    setJobs((list) =>
      list.map((j) => (j.id === jobId ? { ...j, status } : j)),
    );

    try {
      const res = await fetch("/api/outbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "updateStatus", id: jobId, status }),
      });
      if (!res.ok) throw new Error("update failed");
    } catch (e) {
      setJobs(prev);
      console.error(e);
    } finally {
      setUpdatingId(null);
    }
  }

  function refreshOutbox() {
    startRefresh(async () => {
      try {
        const res = await fetch("/api/outbox", { cache: "no-store" });
        if (!res.ok) throw new Error("refresh failed");
        const data = (await res.json()) as OutboxData;
        setJobs(data.jobs);
        setUpdatedAt(data.updatedAt ?? null);
      } catch (e) {
        console.error(e);
      }
    });
  }

  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) refreshOutbox();
    wasActive.current = active;
  }, [active]);

  useEffect(() => {
    if (active) refreshOutbox();
    // 挂载时若已在 Outbox Tab，拉最新数据（Agent 可能刚写完 outbox.json）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          共 {jobs.length} 条匹配岗位
          {updatedAt && (
            <>
              {" · 更新于 "}
              <ClientDateTime iso={updatedAt} className="inline" />
            </>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={refreshOutbox}
          >
            {refreshing ? "刷新中…" : "刷新"}
          </Button>
          <OutboxExportButton jobs={jobs} />
          {filters.map((f) => (
            <button
              key={f.value}
              type="button"
              onClick={() => setFilter(f.value)}
              className={cn(
                buttonVariants({
                  variant: filter === f.value ? "default" : "outline",
                  size: "sm",
                }),
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {visibleJobs.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground py-10 text-center text-sm">
            暂无匹配岗位。填写 Inbox 并发送「开始」后，Agent 会将结果写入此处。
          </CardContent>
        </Card>
      )}

      {visibleJobs.map((job) => {
        const linkLabel = applyLinkLabel(job.directLink);
        const isPortal = classifyApplyLink(job.directLink) === "portal";
        const busy = updatingId === job.id;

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
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => startStatusTransition(() => void updateStatus(job.id, "reviewed"))}
                  >
                    {busy ? "…" : "标记已阅"}
                  </Button>
                )}
                {job.status !== "skipped" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => startStatusTransition(() => void updateStatus(job.id, "skipped"))}
                  >
                    {busy ? "…" : "跳过"}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
