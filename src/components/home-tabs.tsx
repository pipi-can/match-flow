"use client";

import Link from "next/link";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { InboxForm } from "@/components/inbox-form";
import { OutboxList } from "@/components/outbox-list";
import type { InboxData, OutboxData } from "@/lib/types";

interface HomeTabsProps {
  initialInbox: InboxData;
  initialOutbox: OutboxData;
  saved?: boolean;
  started?: boolean;
  error?: string;
}

export function HomeTabs({
  initialInbox,
  initialOutbox,
  saved,
  started,
  error,
}: HomeTabsProps) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">秋招岗位收集工作流</h1>
        <p className="text-muted-foreground text-sm">
          Inbox 录入简历与收集网站，Outbox 查看 Agent 筛选后的匹配岗位
        </p>
      </header>

      <Tabs defaultValue="inbox" className="w-full">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="inbox">Inbox</TabsTrigger>
          <TabsTrigger value="outbox">Outbox</TabsTrigger>
        </TabsList>
        <TabsContent value="inbox" className="mt-6">
          <InboxForm
            inbox={initialInbox}
            saved={saved}
            started={started}
            error={error}
          />
        </TabsContent>
        <TabsContent value="outbox" className="mt-6">
          <OutboxList initialOutbox={initialOutbox} />
        </TabsContent>
      </Tabs>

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
