"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { defaultExportFilename, jobsToMarkdown } from "@/lib/export-outbox-md";
import type { MatchedJob } from "@/lib/types";

interface OutboxExportButtonProps {
  jobs: MatchedJob[];
}

function downloadBlob(content: string, filename: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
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

async function saveMarkdown(content: string, suggestedName: string) {
  const picker = (
    window as Window & {
      showSaveFilePicker?: (options: {
        suggestedName?: string;
        types?: { description: string; accept: Record<string, string[]> }[];
      }) => Promise<FileSystemFileHandle>;
    }
  ).showSaveFilePicker;

  if (!picker) {
    downloadBlob(content, suggestedName);
    return "download" as const;
  }

  try {
    const handle = await picker({
      suggestedName,
      types: [
        {
          description: "Markdown 文档",
          accept: { "text/markdown": [".md"] },
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
    return "picker" as const;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    downloadBlob(content, suggestedName);
    return "fallback" as const;
  }
}

export function OutboxExportButton({ jobs }: OutboxExportButtonProps) {
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  function patch(state: { exporting?: boolean; message?: string | null }) {
    if (!mountedRef.current) return;
    if (state.exporting !== undefined) setExporting(state.exporting);
    if (state.message !== undefined) setMessage(state.message);
  }

  async function handleExport() {
    if (jobs.length === 0) {
      patch({ message: "暂无岗位可导出" });
      return;
    }

    patch({ exporting: true, message: null });

    try {
      const content = jobsToMarkdown(jobs);
      const mode = await saveMarkdown(content, defaultExportFilename());
      if (mode === "picker") {
        patch({ message: "已保存" });
      } else if (mode === "fallback") {
        patch({ message: "已下载（当前环境不支持自选路径，请查下载目录）" });
      } else {
        patch({ message: "已下载" });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        patch({ message: null });
      } else {
        patch({ message: "导出失败，请重试" });
        console.error(err);
      }
    } finally {
      patch({ exporting: false });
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
