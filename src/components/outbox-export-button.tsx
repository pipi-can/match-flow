"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { MatchedJob } from "@/lib/types";

interface OutboxExportButtonProps {
  jobs: MatchedJob[];
}

export function OutboxExportButton({ jobs }: OutboxExportButtonProps) {
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function handleExport() {
    if (jobs.length === 0) {
      setMessage("暂无岗位可导出");
      return;
    }

    setExporting(true);
    setMessage(null);

    try {
      const res = await fetch("/api/outbox/export", { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; path?: string; error?: string };
      if (!res.ok) {
        setMessage(data.error ?? "导出失败，请重试");
        return;
      }
      setMessage(`已保存至 ${data.path}`);
    } catch (err) {
      console.error(err);
      setMessage("导出失败，请重试");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={exporting || jobs.length === 0}
        onClick={handleExport}
      >
        {exporting ? "导出中…" : "导出 Markdown"}
      </Button>
      {message && (
        <span className="text-muted-foreground text-xs">{message}</span>
      )}
    </div>
  );
}
