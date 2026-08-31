import { NextResponse } from "next/server";
import { readInbox, mutateInbox } from "@/lib/storage";
import { validatePublishDateRange } from "@/lib/validate-publish-dates";

export async function POST() {
  const inbox = await readInbox();

  const dates = validatePublishDateRange(
    inbox.earliestPublishDate,
    inbox.latestPublishDate,
  );
  if (!dates.ok) {
    const messages: Record<string, string> = {
      earliest: "请先设置最早发布时间",
      latest: "请先设置最晚发布时间",
      date_range: "最晚发布时间不能早于最早发布时间",
    };
    return NextResponse.json(
      { error: messages[dates.error] ?? dates.error },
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
