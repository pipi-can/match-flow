import { spawn } from "child_process";
import path from "path";
import { NextResponse } from "next/server";
import { mutateInbox, readInbox } from "@/lib/storage";
import { validatePublishDateRange } from "@/lib/validate-publish-dates";
import type { InboxData } from "@/lib/types";
import {
  isWorkflowRunning,
  readWorkflowRun,
  writeWorkflowRun,
} from "@/lib/workflow-run";

type RunBody = {
  earliestPublishDate?: string;
  latestPublishDate?: string;
  resume?: InboxData["resume"];
  sites?: InboxData["sites"];
};

export async function POST(request: Request) {
  const run = await readWorkflowRun();
  if (isWorkflowRunning(run)) {
    return NextResponse.json({ error: "already_running" }, { status: 409 });
  }

  let body: RunBody = {};
  try {
    body = (await request.json()) as RunBody;
  } catch {
    /* 允许空 body，使用已保存的 inbox */
  }

  const inbox = await readInbox();

  if (body.earliestPublishDate !== undefined || body.latestPublishDate !== undefined) {
    const dates = validatePublishDateRange(
      body.earliestPublishDate ?? inbox.earliestPublishDate,
      body.latestPublishDate ?? inbox.latestPublishDate,
    );
    if (!dates.ok) {
      return NextResponse.json({ error: dates.error }, { status: 400 });
    }
    if (!body.sites?.length && !inbox.sites.length) {
      return NextResponse.json({ error: "sites" }, { status: 400 });
    }
    await mutateInbox((draft) => {
      if (body.earliestPublishDate) draft.earliestPublishDate = body.earliestPublishDate;
      if (body.latestPublishDate) draft.latestPublishDate = body.latestPublishDate;
      if (body.resume) draft.resume = body.resume;
      if (body.sites?.length) draft.sites = body.sites;
      draft.workflowStatus = "requested";
      draft.requestedAt = new Date().toISOString();
      draft.sites = draft.sites.map((s) => ({
        ...s,
        status: s.status === "done" ? "done" : "pending",
      }));
    });
  } else {
    const dates = validatePublishDateRange(
      inbox.earliestPublishDate,
      inbox.latestPublishDate,
    );
    if (!dates.ok) {
      return NextResponse.json({ error: dates.error }, { status: 400 });
    }
    if (inbox.sites.length === 0) {
      return NextResponse.json({ error: "sites" }, { status: 400 });
    }
    await mutateInbox((draft) => {
      draft.workflowStatus = "requested";
      draft.requestedAt = new Date().toISOString();
    });
  }

  const script = path.join(process.cwd(), "scripts", "run-workflow.mjs");
  const child = spawn(process.execPath, [script], {
    cwd: process.cwd(),
    detached: true,
    stdio: "ignore",
    env: process.env,
  });
  child.unref();

  await writeWorkflowRun({
    status: "running",
    phase: "启动中",
    log: ["正在启动扫描进程…"],
    error: null,
    pid: child.pid,
    startedAt: new Date().toISOString(),
    finishedAt: null,
  });

  return NextResponse.json({ ok: true, pid: child.pid });
}
