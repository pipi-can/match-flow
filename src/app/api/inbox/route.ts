import { NextResponse } from "next/server";
import { mutateInbox } from "@/lib/storage";
import type { InboxData, JobSite } from "@/lib/types";

export async function GET() {
  const { readInbox } = await import("@/lib/storage");
  const inbox = await readInbox();
  return NextResponse.json(inbox);
}

export async function PUT(request: Request) {
  const { writeInbox } = await import("@/lib/storage");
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

  switch (body.action) {
    case "updateSites": {
      const inbox = await mutateInbox((inbox) => {
        inbox.sites = body.sites;
      });
      return NextResponse.json({ ok: true, inbox });
    }
    case "save": {
      const inbox = await mutateInbox((inbox) => {
        inbox.earliestPublishDate = body.earliestPublishDate;
        inbox.resume = body.resume;
        // 防止误传空 sites 覆盖已有收集网站
        if (body.sites.length > 0 || inbox.sites.length === 0) {
          inbox.sites = body.sites;
        }
      });
      return NextResponse.json({ ok: true, inbox });
    }
    case "startWorkflow": {
      if (!body.earliestPublishDate) {
        return NextResponse.json({ error: "earliest" }, { status: 400 });
      }
      if (body.sites.length === 0) {
        return NextResponse.json({ error: "sites" }, { status: 400 });
      }
      const inbox = await mutateInbox((inbox) => {
        inbox.earliestPublishDate = body.earliestPublishDate;
        inbox.resume = body.resume;
        inbox.sites = body.sites;
        inbox.workflowStatus = "requested";
        inbox.requestedAt = new Date().toISOString();
        inbox.sites = inbox.sites.map((s) => ({
          ...s,
          status: s.status === "done" ? "done" : "pending",
        }));
      });
      return NextResponse.json({ ok: true, inbox });
    }
  }
}
