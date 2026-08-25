import { HomeTabs } from "@/components/home-tabs";
import { readInbox, readOutbox } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; started?: string; error?: string }>;
}) {
  const params = await searchParams;
  const [initialInbox, initialOutbox] = await Promise.all([
    readInbox(),
    readOutbox(),
  ]);

  return (
    <HomeTabs
      initialInbox={initialInbox}
      initialOutbox={initialOutbox}
      saved={params.saved === "1"}
      started={params.started === "1"}
      error={params.error}
    />
  );
}
