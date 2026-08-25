import { HomeTabs } from "@/components/home-tabs";
import { readInbox, readOutbox } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [initialInbox, initialOutbox] = await Promise.all([
    readInbox(),
    readOutbox(),
  ]);

  return <HomeTabs initialInbox={initialInbox} initialOutbox={initialOutbox} />;
}
