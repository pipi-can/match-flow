import { NextResponse } from "next/server";
import { readInbox, writeInbox } from "@/lib/storage";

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

  inbox.workflowStatus = "requested";
  inbox.requestedAt = new Date().toISOString();
  inbox.sites = inbox.sites.map((s) => ({
    ...s,
    status: s.status === "done" ? "done" : "pending",
  }));

  await writeInbox(inbox);
  return NextResponse.json({ ok: true, inbox });
}
