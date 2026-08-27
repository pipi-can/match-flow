import { Suspense } from "react";
import { AppShellFrame, Workspace } from "@/components/workspace";
import { readInbox, readOutbox } from "@/lib/storage";
import type { MatchedJob } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{
    saved?: string;
    started?: string;
    error?: string;
    tab?: string;
    filter?: string;
  }>;
}) {
  const params = await searchParams;
  const filterParam = params.filter ?? "all";
  const filter: "all" | MatchedJob["status"] =
    filterParam === "new" ||
    filterParam === "reviewed" ||
    filterParam === "skipped"
      ? filterParam
      : "all";

  const [inbox, outbox] = await Promise.all([readInbox(), readOutbox()]);

  return (
    <AppShellFrame>
      <Suspense>
        <Workspace
          inbox={inbox}
          outbox={outbox}
          saved={params.saved === "1"}
          started={params.started === "1"}
          error={params.error}
          initialFilter={filter}
          initialTab={params.tab === "outbox" ? "outbox" : "inbox"}
        />
      </Suspense>
    </AppShellFrame>
  );
}
