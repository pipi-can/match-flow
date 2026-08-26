"use client";

import { formatZhDateTime } from "@/lib/format-datetime";

interface ClientDateTimeProps {
  iso: string;
  prefix?: string;
  className?: string;
}

/** 日期展示：SSR 与客户端均用 Asia/Shanghai，避免 hydration mismatch */
export function ClientDateTime({ iso, prefix = "", className }: ClientDateTimeProps) {
  return (
    <span className={className} suppressHydrationWarning>
      {prefix}
      {formatZhDateTime(iso)}
    </span>
  );
}
