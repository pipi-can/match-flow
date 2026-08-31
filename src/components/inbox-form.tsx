"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { ClientDateTime } from "@/components/client-datetime";

const statusLabels: Record<InboxData["workflowStatus"], string> = {
  idle: "待启动",
  requested: "已排队",
  running: "扫描进行中",
  completed: "本轮扫描已完成",
};

const errorMessages: Record<string, string> = {
  earliest: "请先设置最早发布时间",
  latest: "请先设置最晚发布时间",
  date_range: "最晚发布时间不能早于最早发布时间",
  sites: "请至少添加一个求职收集网站",
  already_running: "已有扫描任务在运行，请等待完成",
  need_update: "代码版本过旧，请在项目目录执行 git pull 后重启 npm run dev",
  start_failed: "启动失败，请看终端 npm run dev 窗口里的报错",
};

const AUTO_SAVE_MS = 1200;

function newSiteId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

interface InboxFormProps {
  inbox: InboxData;
  saved?: boolean;
  started?: boolean;
  error?: string;
}

export function InboxForm({
  inbox: initialInbox,
  saved: initialSaved,
  started: initialStarted,
  error: initialError,
}: InboxFormProps) {
  const [inbox, setInbox] = useState(initialInbox);
  const [message, setMessage] = useState<{
    saved?: boolean;
    started?: boolean;
    error?: string;
  }>({
    saved: initialSaved,
    started: initialStarted,
    error: initialError,
  });
  const [manualSaving, setManualSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [autoSaving, setAutoSaving] = useState(false);
  const [autoSavedAt, setAutoSavedAt] = useState<number | null>(null);
  const [runPhase, setRunPhase] = useState<string | null>(null);
  const [runLog, setRunLog] = useState<string[]>([]);
  const [runError, setRunError] = useState<string | null>(null);

  const [earliestPublishDate, setEarliestPublishDate] = useState(
    initialInbox.earliestPublishDate ?? "",
  );
  const [latestPublishDate, setLatestPublishDate] = useState(
    initialInbox.latestPublishDate ?? "",
  );
  const [rawText, setRawText] = useState(initialInbox.resume.rawText ?? "");
  const [targetRoles, setTargetRoles] = useState(initialInbox.resume.targetRoles ?? "");
  const [notes, setNotes] = useState(initialInbox.resume.notes ?? "");

  const autoSaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveGenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const lastSavedHashRef = useRef("");

  const formPayload = useCallback(
    (sites = inbox.sites) => ({
      earliestPublishDate,
      latestPublishDate,
      resume: { rawText, targetRoles, notes },
      sites,
    }),
    [earliestPublishDate, latestPublishDate, rawText, targetRoles, notes, inbox.sites],
  );

  const payloadHash = useCallback(
    (payload: ReturnType<typeof formPayload>) => JSON.stringify(payload),
    [],
  );

  async function postInbox(body: object, signal?: AbortSignal) {
    const res = await fetch("/api/inbox", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) {
      const data = (await res.json()) as { error?: string };
      throw new Error(data.error ?? "request_failed");
    }
    const data = (await res.json()) as { inbox?: InboxData };
    if (data.inbox) {
      setInbox(data.inbox);
      setEarliestPublishDate(data.inbox.earliestPublishDate ?? "");
      setLatestPublishDate(data.inbox.latestPublishDate ?? "");
    }
  }

  function cancelInFlight() {
    abortRef.current?.abort();
    abortRef.current = null;
  }

  function clearAutoSaveTimer() {
    if (autoSaveTimer.current) {
      clearTimeout(autoSaveTimer.current);
      autoSaveTimer.current = null;
    }
  }

  async function persistSave(
    payload: ReturnType<typeof formPayload>,
    opts: { manual?: boolean; action?: "save" | "startWorkflow" } = {},
  ) {
    const hash = payloadHash(payload);
    if (!opts.manual && hash === lastSavedHashRef.current) return;

    saveGenRef.current += 1;
    const gen = saveGenRef.current;
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;

    if (opts.manual) setManualSaving(true);
    else setAutoSaving(true);

    try {
      const action = opts.action ?? "save";
      await postInbox({ action, ...payload }, controller.signal);
      if (gen !== saveGenRef.current) return;
      lastSavedHashRef.current = hash;
      if (opts.manual) {
        setMessage({ saved: true });
      }
      setAutoSavedAt(Date.now());
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      if (gen !== saveGenRef.current) return;
      if (opts.manual) setMessage({ error: String(e) });
      else console.error(e);
    } finally {
      if (gen === saveGenRef.current) {
        abortRef.current = null;
        if (opts.manual) setManualSaving(false);
        else setAutoSaving(false);
      }
    }
  }

  function scheduleAutoSave(sites?: JobSite[]) {
    clearAutoSaveTimer();
    autoSaveTimer.current = setTimeout(() => {
      autoSaveTimer.current = null;
      if (manualSaving || starting) return;
      void persistSave(formPayload(sites));
    }, AUTO_SAVE_MS);
  }

  useEffect(() => {
    lastSavedHashRef.current = payloadHash(formPayload());
    return () => {
      clearAutoSaveTimer();
      cancelInFlight();
    };
    // 仅挂载时记录初始 hash
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function poll() {
      try {
        const res = await fetch("/api/workflow/status", { cache: "no-store" });
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as {
          run?: {
            status?: string;
            phase?: string;
            log?: string[];
            error?: string | null;
          };
          workflowStatus?: InboxData["workflowStatus"];
        };
        if (cancelled) return;
        if (data.run?.phase) setRunPhase(data.run.phase);
        if (data.run?.log) setRunLog(data.run.log);
        if (data.run?.error) setRunError(data.run.error);
        if (data.workflowStatus) {
          setInbox((prev) => ({ ...prev, workflowStatus: data.workflowStatus! }));
        }
        const active =
          data.run?.status === "running" || data.workflowStatus === "running";
        if (active) {
          timer = setTimeout(poll, 2000);
        } else if (data.run?.status === "failed") {
          setStarting(false);
        } else if (data.run?.status === "completed") {
          setStarting(false);
          setMessage({ started: true });
        }
      } catch {
        if (!cancelled) timer = setTimeout(poll, 3000);
      }
    }

    if (
      inbox.workflowStatus === "running" ||
      inbox.workflowStatus === "requested" ||
      starting
    ) {
      void poll();
    }

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [inbox.workflowStatus, starting]);

  function patchResume(field: "rawText" | "targetRoles" | "notes", value: string) {
    if (field === "rawText") setRawText(value);
    else if (field === "targetRoles") setTargetRoles(value);
    else setNotes(value);
    scheduleAutoSave();
  }

  function patchEarliestDate(value: string) {
    setEarliestPublishDate(value);
    scheduleAutoSave();
  }

  function patchLatestDate(value: string) {
    setLatestPublishDate(value);
    scheduleAutoSave();
  }

  function patchSites(sites: JobSite[]) {
    setInbox((prev) => ({ ...prev, sites }));
    scheduleAutoSave(sites);
  }

  function handleAddSite() {
    patchSites([
      ...inbox.sites,
      { id: newSiteId(), name: "", url: "", notes: "", status: "pending" },
    ]);
  }

  function handleRemoveSite(siteId: string) {
    patchSites(inbox.sites.filter((s) => s.id !== siteId));
  }

  function updateSite(siteId: string, patch: Partial<JobSite>) {
    const sites = inbox.sites.map((s) => (s.id === siteId ? { ...s, ...patch } : s));
    patchSites(sites);
  }

  function handleSave() {
    clearAutoSaveTimer();
    setMessage({});
    void persistSave(formPayload(), { manual: true });
  }

  async function handleStart() {
    clearAutoSaveTimer();
    setMessage({});
    setRunError(null);
    setRunLog([]);
    setStarting(true);
    saveGenRef.current += 1;
    cancelInFlight();
    abortRef.current = null;

    const payload = formPayload();
    try {
      const res = await fetch("/api/workflow/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        if (res.status === 404) {
          throw new Error("need_update");
        }
        throw new Error(data.error ?? "start_failed");
      }
      lastSavedHashRef.current = payloadHash(payload);
      setInbox((prev) => ({
        ...prev,
        workflowStatus: "running",
        requestedAt: new Date().toISOString(),
        startedAt: new Date().toISOString(),
      }));
      setRunPhase("启动中");
      setMessage({ started: true });
    } catch (e) {
      const code = e instanceof Error ? e.message : "unknown";
      setMessage({ error: errorMessages[code] ?? code });
      setStarting(false);
    }
  }

  const busy = manualSaving || starting || inbox.workflowStatus === "running";

  return (
    <div className="space-y-6">
      <Alert>
        <AlertTitle>使用方式</AlertTitle>
        <AlertDescription>
          填写简历与收集网站后，点击「开始扫描」即可在本地自动跑完全流程（拉取公告 →
          进官网读 JD → 匹配写入 Outbox）。Round 2 可能需数十分钟，请保持终端
          <code className="mx-1">npm run dev</code> 不要关。首次运行若报 Playwright
          错误，在项目目录执行{" "}
          <code className="mx-1">npx playwright install chromium</code>。不会替你投递简历。
        </AlertDescription>
      </Alert>

      <Card className="border-primary/30 bg-primary/5">
        <CardContent className="flex flex-col gap-4 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <p className="font-medium">一键扫描</p>
            <p className="text-muted-foreground text-sm">
              在 <strong>Inbox</strong> 标签页，填好简历和网站后点右侧按钮。扫描日志会出现在下方。
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={handleSave}>
              {manualSaving ? "保存中…" : "保存 Inbox"}
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={busy}
              onClick={handleStart}
              className="min-w-32"
            >
              {starting || inbox.workflowStatus === "running"
                ? "扫描中…"
                : "开始扫描"}
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">工作流：{statusLabels[inbox.workflowStatus]}</Badge>
        {inbox.requestedAt && (
          <ClientDateTime
            iso={inbox.requestedAt}
            prefix="请求时间："
            className="text-muted-foreground text-xs"
          />
        )}
        {manualSaving && (
          <span className="text-muted-foreground text-xs">正在保存…</span>
        )}
        {autoSaving && !manualSaving && (
          <span className="text-muted-foreground text-xs">后台自动保存中…</span>
        )}
        {autoSavedAt && !manualSaving && !autoSaving && (
          <span className="text-muted-foreground text-xs">已自动保存</span>
        )}
        {runPhase && (starting || inbox.workflowStatus === "running") && (
          <span className="text-muted-foreground text-xs">当前：{runPhase}</span>
        )}
        {inbox.workflowStatus === "completed" && (
          <span className="text-muted-foreground text-xs">
            上一轮已完成，修改后点「开始扫描」可再跑一轮
          </span>
        )}
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>筛选条件</CardTitle>
            <CardDescription>
              只收集发布时间在最早与最晚日期之间（含当天）的校招岗位
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid max-w-md gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="earliestDate">最早发布时间</Label>
                <Input
                  id="earliestDate"
                  type="date"
                  value={earliestPublishDate ?? ""}
                  onChange={(e) => patchEarliestDate(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="latestDate">最晚发布时间</Label>
                <Input
                  id="latestDate"
                  type="date"
                  value={latestPublishDate ?? ""}
                  onChange={(e) => patchLatestDate(e.target.value)}
                />
              </div>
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
                placeholder={
                  "直接粘贴你的完整简历，例如：\n\n张三 | 本科 | 计算机科学与技术\n\n技能：C/C++、Qt、Linux、嵌入式开发、Python"
                }
                rows={14}
                className="font-mono text-sm leading-relaxed"
                value={rawText}
                onChange={(e) => patchResume("rawText", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="targetRoles">目标岗位关键词</Label>
              <Input
                id="targetRoles"
                placeholder="上位机, 软件开发, 嵌入式Linux应用"
                value={targetRoles}
                onChange={(e) => patchResume("targetRoles", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">其他说明（可选）</Label>
              <Textarea
                id="notes"
                rows={2}
                placeholder="例：排除销售岗；优先江浙沪"
                value={notes}
                onChange={(e) => patchResume("notes", e.target.value)}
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
              disabled={busy}
              onClick={handleAddSite}
            >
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
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive"
                    disabled={busy}
                    onClick={() => handleRemoveSite(site.id)}
                  >
                    删除
                  </Button>
                </div>
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor={`site-${site.id}-name`}>网站名称</Label>
                    <Input
                      id={`site-${site.id}-name`}
                      placeholder="例：2026秋招汇总表"
                      value={site.name}
                      onChange={(e) =>
                        updateSite(site.id, { name: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`site-${site.id}-url`}>链接 URL</Label>
                    <Input
                      id={`site-${site.id}-url`}
                      placeholder="https://..."
                      value={site.url}
                      onChange={(e) => updateSite(site.id, { url: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`site-${site.id}-notes`}>备注（可选）</Label>
                  <Input
                    id={`site-${site.id}-notes`}
                    placeholder="例：飞书文档 / 公众号文章"
                    value={site.notes}
                    onChange={(e) =>
                      updateSite(site.id, { notes: e.target.value })
                    }
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {message.saved && (
          <Alert>
            <AlertDescription>已保存</AlertDescription>
          </Alert>
        )}
        {(starting || inbox.workflowStatus === "running") && (
          <Alert>
            <AlertTitle>扫描进行中</AlertTitle>
            <AlertDescription>
              {runPhase ? `当前阶段：${runPhase}` : "正在启动…"}
              {runLog.length > 0 && (
                <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap font-mono text-xs leading-relaxed">
                  {runLog.slice(-30).join("\n")}
                </pre>
              )}
              {!runLog.length && (
                <p className="text-muted-foreground mt-2 text-xs">
                  若长时间无日志，请看运行 npm run dev 的那个终端窗口有没有报错。
                </p>
              )}
            </AlertDescription>
          </Alert>
        )}
        {message.started && inbox.workflowStatus === "completed" && (
          <Alert>
            <AlertDescription>
              扫描完成。请切换到 Outbox 标签页查看匹配岗位。
            </AlertDescription>
          </Alert>
        )}
        {runError && (
          <Alert variant="destructive">
            <AlertDescription>{runError}</AlertDescription>
          </Alert>
        )}
        {message.error && (
          <Alert variant="destructive">
            <AlertDescription>
              {errorMessages[message.error] ?? message.error}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </div>
  );
}
