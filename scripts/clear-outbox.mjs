#!/usr/bin/env node
/** 清空 Outbox，换简历重新扫描前执行 */
import { writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outboxPath = join(root, "data", "outbox.json");

await writeFile(
  outboxPath,
  JSON.stringify({ jobs: [], updatedAt: new Date().toISOString() }, null, 2)
);
console.log("Outbox cleared.");
