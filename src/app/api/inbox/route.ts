import { NextResponse } from "next/server";
import { readInbox, writeInbox } from "@/lib/storage";
import type { InboxData, JobSite } from "@/lib/types";

export async function GET() {
  const inbox = await readInbox();
  return NextResponse.json(inbox);
}

export async function PUT(request: Request) {
  const body = (await request.json()) as InboxData;
  await writeInbox(body);
  return NextResponse.json({ ok: true });
}

export async function POST(request: Request) {
  const body = (await request.json()) as
    | { action: "updateSites"; sites: JobSite[] }
    | {
        action: "save";
        earliestPublishDate: string;
        resume: InboxData["resume"];
        sites: JobSite[];
      }
    | {
        action: "startWorkflow";
        earliestPublishDate: string;
        resume: InboxData["resume"];
        sites: JobSite[];
      };

  const inbox = await readInbox();

  switch (body.action) {
    case "updateSites":
      inbox.sites = body.sites;
      break;
    case "save":
      inbox.earliestPublishDate = body.earliestPublishDate;
      inbox.resume = body.resume;
      inbox.sites = body.sites;
      break;
    case "startWorkflow":
      if (!body.earliestPublishDate) {
        return NextResponse.json({ error: "earliest" }, { status: 400 });
      }
      if (body.sites.length === 0) {
        return NextResponse.json({ error: "sites" }, { status: 400 });
      }
      inbox.earliestPublishDate = body.earliestPublishDate;
      inbox.resume = body.resume;
      inbox.sites = body.sites;
      inbox.workflowStatus = "requested";
      inbox.requestedAt = new Date().toISOString();
      inbox.sites = inbox.sites.map((s) => ({
        ...s,
        status: s.status === "done" ? "done" : "pending",
      }));
      break;
  }

  await writeInbox(inbox);
  return NextResponse.json({ ok: true, inbox });
}
