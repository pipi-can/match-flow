import { NextResponse } from "next/server";
import { readInbox } from "@/lib/storage";
import { readWorkflowRun } from "@/lib/workflow-run";

export async function GET() {
  const [run, inbox] = await Promise.all([readWorkflowRun(), readInbox()]);
  return NextResponse.json({
    run,
    workflowStatus: inbox.workflowStatus,
    sites: inbox.sites.map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status,
    })),
  });
}
