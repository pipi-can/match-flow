import { promises as fs } from "fs";
import path from "path";
import type { InboxData, OutboxData, ResumeProfile } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const INBOX_PATH = path.join(DATA_DIR, "inbox.json");
const OUTBOX_PATH = path.join(DATA_DIR, "outbox.json");
/** Outbox 只展示/导出匹配度达标的岗位 */
export const MIN_OUTBOX_MATCH_SCORE = 60;

const defaultResume = (): ResumeProfile => ({
  rawText: "",
  targetRoles: "上位机, 软件开发, 嵌入式Linux应用",
  notes: "",
});

/** 兼容旧版分字段简历格式 */
function normalizeResume(raw: unknown): ResumeProfile {
  if (!raw || typeof raw !== "object") return defaultResume();
  const r = raw as Record<string, string>;
  if (r.rawText?.trim()) {
    return {
      rawText: r.rawText,
      targetRoles: r.targetRoles || defaultResume().targetRoles,
      notes: r.notes ?? "",
    };
  }
  const parts = [
    r.name && `姓名：${r.name}`,
    r.education && `学历/专业：${r.education}`,
    r.skills && `技能：${r.skills}`,
    r.experience && `经历：${r.experience}`,
    r.notes && `备注：${r.notes}`,
  ].filter(Boolean);
  return {
    rawText: parts.join("\n\n"),
    targetRoles: r.targetRoles || defaultResume().targetRoles,
    notes: "",
  };
}

const defaultInbox = (): InboxData => ({
  earliestPublishDate: "",
  latestPublishDate: "",
  resume: defaultResume(),
  sites: [],
  workflowStatus: "idle",
  updatedAt: new Date().toISOString(),
});

const defaultOutbox = (): OutboxData => ({
  jobs: [],
  updatedAt: new Date().toISOString(),
});

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJson<T>(filePath: string, fallback: () => T): Promise<T> {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    const data = fallback();
    await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
    return data;
  }
}

async function writeJson<T>(filePath: string, data: T): Promise<void> {
  await ensureDataDir();
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), "utf-8");
}

/** 串行化 inbox 写入；同一事件循环内合并多次 mutator，避免自动保存排队卡住手动保存 */
let inboxWriteChain: Promise<unknown> = Promise.resolve();
let pendingMutators: Array<(inbox: InboxData) => void> = [];
let flushScheduled = false;

function scheduleInboxFlush(): Promise<InboxData> {
  if (flushScheduled) {
    return inboxWriteChain as Promise<InboxData>;
  }
  flushScheduled = true;

  inboxWriteChain = inboxWriteChain
    .then(async () => {
      await new Promise<void>((r) => setTimeout(r, 0));
      flushScheduled = false;
      const mutators = pendingMutators.splice(0);
      if (!mutators.length) return readInbox();

      const inbox = await readInbox();
      for (const m of mutators) m(inbox);
      await writeInbox(inbox);
      return inbox;
    })
    .catch((e) => {
      flushScheduled = false;
      pendingMutators = [];
      throw e;
    });

  return inboxWriteChain as Promise<InboxData>;
}

export async function mutateInbox(
  mutator: (inbox: InboxData) => void,
): Promise<InboxData> {
  pendingMutators.push(mutator);
  return scheduleInboxFlush();
}

export async function readInbox(): Promise<InboxData> {
  const data = await readJson(INBOX_PATH, defaultInbox);
  data.resume = normalizeResume(data.resume);
  data.earliestPublishDate = data.earliestPublishDate ?? "";
  data.latestPublishDate = data.latestPublishDate ?? "";
  return data;
}

export async function writeInbox(data: InboxData): Promise<void> {
  data.updatedAt = new Date().toISOString();
  await writeJson(INBOX_PATH, data);
}

export async function readOutbox(): Promise<OutboxData> {
  const data = await readJson(OUTBOX_PATH, defaultOutbox);
  data.jobs = data.jobs.filter((j) => (j.matchScore ?? 0) >= MIN_OUTBOX_MATCH_SCORE);
  return data;
}

export async function writeOutbox(data: OutboxData): Promise<void> {
  data.updatedAt = new Date().toISOString();
  await writeJson(OUTBOX_PATH, data);
}
