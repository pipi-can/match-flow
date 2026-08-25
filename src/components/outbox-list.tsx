"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { MatchedJob, OutboxData } from "@/lib/types";
import { cn } from "@/lib/utils";

function scoreColor(score: number) {
  if (score >= 80) return "default";
  if (score >= 60) return "secondary";
  return "outline";
}

export function OutboxList({ initialOutbox }: { initialOutbox: OutboxData }) {
  const [outbox, setOutbox] = useState<OutboxData>(initialOutbox);
  const [filter, setFilter] = useState<"all" | MatchedJob["status"]>("all");
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/outbox");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setOutbox(await res.json());
      setLoadError(null);
    } catch {
      setLoadError("刷新失败，显示的可能不是最新数据");
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  async function updateStatus(id: string, status: MatchedJob["status"]) {
    const res = await fetch("/api/outbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "updateStatus", id, status }),
    });
    if (res.ok) setOutbox(await res.json());
  }

  const jobs =
    filter === "all" ? outbox.jobs : outbox.jobs.filter((j) => j.status === filter);

  return (
    <div className="space-y-4">
      {loadError && (
        <p className="text-destructive text-sm">{loadError}</p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          共 {outbox.jobs.length} 条匹配岗位
          {outbox.updatedAt && (
            <> · 更新于 {new Date(outbox.updatedAt).toLocaleString("zh-CN")}</>
          )}
        </p>
        <div className="flex items-center gap-2">
          <Select value={filter} onValueChange={(v) => setFilter(v as typeof filter)}>
            <SelectTrigger className="w-36">
              <SelectValue placeholder="筛选" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">全部</SelectItem>
              <SelectItem value="new">未读</SelectItem>
              <SelectItem value="reviewed">已阅</SelectItem>
              <SelectItem value="skipped">跳过</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={load}>
            刷新
          </Button>
        </div>
      </div>

      {jobs.length === 0 && (
        <Card>
          <CardContent className="text-muted-foreground py-10 text-center text-sm">
            暂无匹配岗位。填写 Inbox 并发送「开始」后，Agent 会将结果写入此处。
          </CardContent>
        </Card>
      )}

      {jobs.map((job) => (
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
              <Badge variant="outline">{job.status === "new" ? "未读" : job.status === "reviewed" ? "已阅" : "跳过"}</Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={job.directLink}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ size: "sm" }))}
              >
                打开岗位直链
              </a>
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
                  variant="ghost"
                  size="sm"
                  onClick={() => updateStatus(job.id, "reviewed")}
                >
                  标记已阅
                </Button>
              )}
              {job.status !== "skipped" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => updateStatus(job.id, "skipped")}
                >
                  跳过
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
