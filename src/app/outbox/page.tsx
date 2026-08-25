import { AppShell } from "@/components/app-shell";
import { OutboxList } from "@/components/outbox-list";
import { readOutbox } from "@/lib/storage";
import type { MatchedJob } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function OutboxPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const params = await searchParams;
  const filterParam = params.filter ?? "all";
  const filter: "all" | MatchedJob["status"] =
    filterParam === "new" ||
    filterParam === "reviewed" ||
    filterParam === "skipped"
      ? filterParam
      : "all";

  const outbox = await readOutbox();

  return (
    <AppShell active="outbox">
      <OutboxList outbox={outbox} initialFilter={filter} />
    </AppShell>
  );
}
