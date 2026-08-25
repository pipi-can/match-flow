import { AppShell } from "@/components/app-shell";
import { InboxForm } from "@/components/inbox-form";
import { readInbox } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; started?: string; error?: string }>;
}) {
  const params = await searchParams;
  const inbox = await readInbox();

  return (
    <AppShell active="inbox">
      <InboxForm
        inbox={inbox}
        saved={params.saved === "1"}
        started={params.started === "1"}
        error={params.error}
      />
    </AppShell>
  );
}
