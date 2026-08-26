"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { MatchedJob } from "@/lib/types";

interface OutboxExportButtonProps {
  jobs: MatchedJob[];
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const star = header.match(/filename\*=UTF-8''([^;\s]+)/i);
  if (star?.[1]) return decodeURIComponent(star[1]);
  const plain = header.match(/filename="?([^";\n]+)"?/i);
  return plain?.[1] ?? null;
}

export function OutboxExportButton({ jobs }: OutboxExportButtonProps) {
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const busyRef = useRef(false);

  async function handleExport() {
    if (busyRef.current) return;
    if (jobs.length === 0) {
      setMessage("暂无岗位可导出");
      return;
    }

    busyRef.current = true;
    setExporting(true);
    setMessage(null);

    try {
      const res = await fetch("/api/outbox/export", { method: "GET", cache: "no-store" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setMessage(data.error ?? "导出失败，请重试");
        return;
      }

      const blob = await res.blob();
      if (blob.size === 0) {
        setMessage("导出内容为空，请稍后重试");
        return;
      }

      const filename =
        filenameFromDisposition(res.headers.get("Content-Disposition")) ??
        `秋招投递清单-${new Date().toISOString().slice(0, 10)}.md`;

      triggerDownload(blob, filename);
      setMessage(`已下载 ${filename}（${jobs.length} 条）`);
    } catch (err) {
      console.error(err);
      setMessage("导出失败，请重试");
    } finally {
      setExporting(false);
      busyRef.current = false;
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
