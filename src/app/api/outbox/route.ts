import { NextResponse } from "next/server";
import { readOutbox, writeOutbox } from "@/lib/storage";
import type { MatchedJob, OutboxData } from "@/lib/types";

export async function GET() {
  const outbox = await readOutbox();
  return NextResponse.json(outbox);
}

export async function POST(request: Request) {
  const body = (await request.json()) as
    | { action: "add"; job: MatchedJob }
    | { action: "addMany"; jobs: MatchedJob[] }
    | { action: "updateStatus"; id: string; status: MatchedJob["status"] }
    | { action: "clear" };

  const outbox = await readOutbox();

  switch (body.action) {
    case "add":
      outbox.jobs.unshift(body.job);
      break;
    case "addMany":
      outbox.jobs.unshift(...body.jobs);
      break;
    case "updateStatus": {
      const job = outbox.jobs.find((j) => j.id === body.id);
      if (job) job.status = body.status;
      break;
    }
    case "clear":
      outbox.jobs = [];
      break;
  }

  await writeOutbox(outbox);
  return NextResponse.json(outbox satisfies OutboxData);
}
