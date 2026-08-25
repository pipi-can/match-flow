#!/usr/bin/env node
/**
 * Agent 更新 inbox 工作流状态
 * 用法: node scripts/update-inbox-status.mjs running|completed|idle
 */
import { readFile, writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const inboxPath = join(root, "data", "inbox.json");
const status = process.argv[2];

if (!["idle", "requested", "running", "completed"].includes(status)) {
  console.error("Status must be: idle | requested | running | completed");
  process.exit(1);
}

const inbox = JSON.parse(await readFile(inboxPath, "utf-8"));
inbox.workflowStatus = status;
inbox.updatedAt = new Date().toISOString();
if (status === "running") inbox.startedAt = new Date().toISOString();
if (status === "completed") inbox.completedAt = new Date().toISOString();
await writeFile(inboxPath, JSON.stringify(inbox, null, 2));
console.log(`Inbox workflowStatus -> ${status}`);
