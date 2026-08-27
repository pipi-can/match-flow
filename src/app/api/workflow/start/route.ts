import { NextResponse } from "next/server";
import { readInbox, mutateInbox } from "@/lib/storage";

export async function POST() {
  const inbox = await readInbox();

  if (!inbox.earliestPublishDate) {
    return NextResponse.json(
      { error: "请先设置最早发布时间" },
      { status: 400 },
    );
  }

  if (inbox.sites.length === 0) {
    return NextResponse.json(
      { error: "请至少添加一个求职收集网站" },
      { status: 400 },
    );
  }

  const updated = await mutateInbox((inbox) => {
    inbox.workflowStatus = "requested";
    inbox.requestedAt = new Date().toISOString();
    inbox.sites = inbox.sites.map((s) => ({
      ...s,
      status: s.status === "done" ? "done" : "pending",
    }));
  });

  return NextResponse.json({ ok: true, inbox: updated });
}
