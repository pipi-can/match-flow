"use client";

import { Suspense, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { InboxForm } from "@/components/inbox-form";
import { OutboxList } from "@/components/outbox-list";
import type { InboxData, MatchedJob, OutboxData } from "@/lib/types";

type Tab = "inbox" | "outbox";

interface WorkspaceProps {
  inbox: InboxData;
  outbox: OutboxData;
  saved?: boolean;
  started?: boolean;
  error?: string;
  initialFilter?: "all" | MatchedJob["status"];
  initialTab?: Tab;
}

const navItems: { key: Tab; label: string }[] = [
  { key: "inbox", label: "Inbox" },
  { key: "outbox", label: "Outbox" },
];

function WorkspaceInner({
  inbox,
  outbox,
  saved,
  started,
  error,
  initialFilter = "all",
  initialTab = "inbox",
}: WorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(initialTab);

  const switchTab = useCallback(
    (next: Tab) => {
      setTab(next);
      const params = new URLSearchParams(searchParams.toString());
      if (next === "outbox") params.set("tab", "outbox");
      else params.delete("tab");
      const qs = params.toString();
      router.replace(qs ? `/?${qs}` : "/", { scroll: false });
    },
    [router, searchParams],
  );

  return (
    <>
      <nav className="bg-muted grid w-full max-w-md grid-cols-2 rounded-lg p-[3px]">
        {navItems.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => switchTab(item.key)}
            className={cn(
              "inline-flex h-8 items-center justify-center rounded-md px-3 text-sm font-medium transition-colors",
              tab === item.key
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className={tab === "inbox" ? "block" : "hidden"}>
        <InboxForm inbox={inbox} saved={saved} started={started} error={error} />
      </div>
      <div className={tab === "outbox" ? "block" : "hidden"}>
        <OutboxList outbox={outbox} initialFilter={initialFilter} active={tab === "outbox"} />
      </div>
    </>
  );
}

export function Workspace(props: WorkspaceProps) {
  return (
    <Suspense
      fallback={
        <nav className="bg-muted grid w-full max-w-md grid-cols-2 rounded-lg p-[3px]">
          {navItems.map((item) => (
            <span
              key={item.key}
              className="inline-flex h-8 items-center justify-center rounded-md px-3 text-sm font-medium text-muted-foreground"
            >
              {item.label}
            </span>
          ))}
        </nav>
      }
    >
      <WorkspaceInner {...props} />
    </Suspense>
  );
}

export function AppShellFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">秋招岗位收集工作流</h1>
        <p className="text-muted-foreground text-sm">
          Inbox 录入简历与收集网站，Outbox 查看 Agent 筛选后的匹配岗位
        </p>
      </header>
      {children}
      <footer className="text-muted-foreground border-t pt-4 text-xs">
        数据保存在 <code className="text-foreground">data/inbox.json</code> 与{" "}
        <code className="text-foreground">data/outbox.json</code>。工作流说明见{" "}
        <Link href="/workflow" className="text-primary underline-offset-4 hover:underline">
          /workflow
        </Link>
        。
      </footer>
    </main>
  );
}
