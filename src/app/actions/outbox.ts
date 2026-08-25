"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { readOutbox, writeOutbox } from "@/lib/storage";
import type { MatchedJob } from "@/lib/types";

export async function updateJobStatusAction(formData: FormData) {
  const id = String(formData.get("jobId") ?? "");
  const status = String(formData.get("status") ?? "") as MatchedJob["status"];
  const filter = String(formData.get("filter") ?? "all");

  const outbox = await readOutbox();
  const job = outbox.jobs.find((j) => j.id === id);
  if (job) job.status = status;
  await writeOutbox(outbox);
  revalidatePath("/outbox");
  redirect(filter === "all" ? "/outbox" : `/outbox?filter=${filter}`);
}
