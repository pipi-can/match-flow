"use client";

import { useCallback, useEffect, useState } from "react";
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
import type { InboxData, JobSite } from "@/lib/types";

function newSite(): JobSite {
  return {
    id: crypto.randomUUID(),
    name: "",
    url: "",
    notes: "",
    status: "pending",
  };
}

const statusLabels: Record<InboxData["workflowStatus"], string> = {
  idle: "待启动",
  requested: "已请求，等待 Agent 开始",
  running: "扫描进行中",
  completed: "本轮扫描已完成",
};

export function InboxForm({ initialInbox }: { initialInbox: InboxData }) {
  const [inbox, setInbox] = useState<InboxData>(initialInbox);
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/inbox");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setInbox(await res.json());
      setLoadError(null);
    } catch {
      setLoadError("刷新失败，显示的可能不是最新数据");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(data: InboxData) {
    setSaving(true);
    setMessage(null);
    try {
      await fetch("/api/inbox", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      setInbox(data);
      setMessage("已保存");
    } finally {
      setSaving(false);
    }
  }

  async function handleStart() {
    await save(inbox);
    setStarting(true);
    setMessage(null);
    try {
      const res = await fetch("/api/workflow/start", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error ?? "启动失败");
        return;
      }
      setInbox(data.inbox);
      setMessage("已标记为待扫描。请在对话中发送「开始」让 Agent 执行岗位收集。");
    } finally {
      setStarting(false);
    }
  }

  function updateSite(index: number, patch: Partial<JobSite>) {
    const sites = [...inbox.sites];
    sites[index] = { ...sites[index], ...patch };
    setInbox({ ...inbox, sites });
  }

  return (
    <div className="space-y-6">
      {loadError && (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}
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
              type="date"
              value={inbox.earliestPublishDate}
              onChange={(e) =>
                setInbox({ ...inbox, earliestPublishDate: e.target.value })
              }
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>我的简历信息</CardTitle>
          <CardDescription>
            Agent 将据此分析岗位匹配度（上位机、软件开发、嵌入式 Linux 等）
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="name">姓名（可选）</Label>
            <Input
              id="name"
              value={inbox.resume.name}
              onChange={(e) =>
                setInbox({
                  ...inbox,
                  resume: { ...inbox.resume, name: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="education">学历 / 专业</Label>
            <Input
              id="education"
              placeholder="例：本科，计算机科学与技术"
              value={inbox.resume.education}
              onChange={(e) =>
                setInbox({
                  ...inbox,
                  resume: { ...inbox.resume, education: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="skills">技能栈</Label>
            <Textarea
              id="skills"
              placeholder="例：C/C++、Qt、Linux、嵌入式、Python、上位机开发…"
              rows={3}
              value={inbox.resume.skills}
              onChange={(e) =>
                setInbox({
                  ...inbox,
                  resume: { ...inbox.resume, skills: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="targetRoles">目标岗位关键词</Label>
            <Input
              id="targetRoles"
              placeholder="上位机, 软件开发, 嵌入式Linux应用"
              value={inbox.resume.targetRoles}
              onChange={(e) =>
                setInbox({
                  ...inbox,
                  resume: { ...inbox.resume, targetRoles: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="experience">项目 / 实习经历摘要</Label>
            <Textarea
              id="experience"
              rows={4}
              value={inbox.resume.experience}
              onChange={(e) =>
                setInbox({
                  ...inbox,
                  resume: { ...inbox.resume, experience: e.target.value },
                })
              }
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="notes">其他说明（可选）</Label>
            <Textarea
              id="notes"
              rows={2}
              placeholder="例：排除销售岗；优先江浙沪"
              value={inbox.resume.notes}
              onChange={(e) =>
                setInbox({
                  ...inbox,
                  resume: { ...inbox.resume, notes: e.target.value },
                })
              }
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
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setInbox({ ...inbox, sites: [...inbox.sites, newSite()] })}
          >
            添加网站
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {inbox.sites.length === 0 && (
            <p className="text-muted-foreground text-sm">
              还没有网站。点击「添加网站」填入校招汇总表链接。
            </p>
          )}
          {inbox.sites.map((site, i) => (
            <div
              key={site.id}
              className="space-y-3 rounded-lg border p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge variant="secondary">
                  {site.status === "pending" && "待处理"}
                  {site.status === "processing" && "处理中"}
                  {site.status === "done" && "已完成"}
                  {site.status === "error" && "出错"}
                </Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive"
                  onClick={() =>
                    setInbox({
                      ...inbox,
                      sites: inbox.sites.filter((_, idx) => idx !== i),
                    })
                  }
                >
                  删除
                </Button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>网站名称</Label>
                  <Input
                    placeholder="例：2026秋招汇总表"
                    value={site.name}
                    onChange={(e) => updateSite(i, { name: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>链接 URL</Label>
                  <Input
                    placeholder="https://..."
                    value={site.url}
                    onChange={(e) => updateSite(i, { url: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label>备注（可选）</Label>
                <Input
                  placeholder="例：飞书文档 / 公众号文章"
                  value={site.notes}
                  onChange={(e) => updateSite(i, { notes: e.target.value })}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {message && (
        <Alert>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-3">
        <Button onClick={() => save(inbox)} disabled={saving}>
          {saving ? "保存中…" : "保存 Inbox"}
        </Button>
        <Button variant="default" onClick={handleStart} disabled={starting}>
          {starting ? "提交中…" : "标记开始扫描"}
        </Button>
      </div>
    </div>
  );
}
