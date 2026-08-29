import { promises as fs } from "fs";
import path from "path";

export type WorkflowRunStatus = "idle" | "running" | "completed" | "failed";

export interface WorkflowRunState {
  status: WorkflowRunStatus;
  phase?: string;
  log?: string[];
  error?: string | null;
  pid?: number;
  startedAt?: string;
  finishedAt?: string | null;
  updatedAt?: string;
}

const RUN_PATH = path.join(process.cwd(), "data", "workflow-run.json");

export async function readWorkflowRun(): Promise<WorkflowRunState> {
  try {
    const raw = await fs.readFile(RUN_PATH, "utf-8");
    return JSON.parse(raw) as WorkflowRunState;
  } catch {
    return { status: "idle", log: [] };
  }
}

export async function writeWorkflowRun(state: WorkflowRunState): Promise<void> {
  await fs.mkdir(path.dirname(RUN_PATH), { recursive: true });
  await fs.writeFile(
    RUN_PATH,
    JSON.stringify({ ...state, updatedAt: new Date().toISOString() }, null, 2),
    "utf-8",
  );
}

export function isWorkflowRunning(state: WorkflowRunState): boolean {
  return state.status === "running";
}
