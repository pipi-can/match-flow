#!/usr/bin/env node
/**
 * Agent 向 Outbox 追加匹配岗位
 * 用法: node scripts/add-job.mjs '<json>'
 * 或: node scripts/add-job.mjs --file job.json
 */
import { readFile, writeFile, mkdir } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outboxPath = join(root, "data", "outbox.json");

async function main() {
  const arg = process.argv[2];
  if (!arg) {
    console.error("Usage: node scripts/add-job.mjs '<json>' | --file path");
    process.exit(1);
  }

  let payload;
  if (arg === "--file") {
    payload = JSON.parse(await readFile(process.argv[3], "utf-8"));
  } else {
    payload = JSON.parse(arg);
  }

  await mkdir(dirname(outboxPath), { recursive: true });

  let outbox;
  try {
    outbox = JSON.parse(await readFile(outboxPath, "utf-8"));
  } catch {
    outbox = { jobs: [], updatedAt: new Date().toISOString() };
  }

  const jobs = Array.isArray(payload) ? payload : [payload];
  for (const job of jobs) {
    if (!job.id) job.id = crypto.randomUUID();
    if (!job.createdAt) job.createdAt = new Date().toISOString();
    if (!job.status) job.status = "new";
    outbox.jobs.unshift(job);
  }

  outbox.updatedAt = new Date().toISOString();
  await writeFile(outboxPath, JSON.stringify(outbox, null, 2));
  console.log(`Added ${jobs.length} job(s). Total: ${outbox.jobs.length}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
