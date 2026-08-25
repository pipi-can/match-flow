import { promises as fs } from "fs";
import path from "path";
import type { InboxData, OutboxData } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const INBOX_PATH = path.join(DATA_DIR, "inbox.json");
const OUTBOX_PATH = path.join(DATA_DIR, "outbox.json");

const defaultInbox = (): InboxData => ({
  earliestPublishDate: "",
  resume: {
    name: "",
    education: "",
    skills: "",
    targetRoles: "上位机, 软件开发, 嵌入式Linux应用",
    experience: "",
    notes: "",
  },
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

export async function readInbox(): Promise<InboxData> {
  return readJson(INBOX_PATH, defaultInbox);
}

export async function writeInbox(data: InboxData): Promise<void> {
  data.updatedAt = new Date().toISOString();
  await writeJson(INBOX_PATH, data);
}

export async function readOutbox(): Promise<OutboxData> {
  return readJson(OUTBOX_PATH, defaultOutbox);
}

export async function writeOutbox(data: OutboxData): Promise<void> {
  data.updatedAt = new Date().toISOString();
  await writeJson(OUTBOX_PATH, data);
}
