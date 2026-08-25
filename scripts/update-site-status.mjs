#!/usr/bin/env node
/**
 * Agent 标记某个收集网站处理状态
 * 用法: node scripts/update-site-status.mjs <siteId> pending|processing|done|error [errorMessage]
 */
import { readFile, writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const [siteId, siteStatus, ...errParts] = process.argv.slice(2);
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const inboxPath = join(root, "data", "inbox.json");

const inbox = JSON.parse(await readFile(inboxPath, "utf-8"));
const site = inbox.sites.find((s) => s.id === siteId);
if (!site) {
  console.error("Site not found:", siteId);
  process.exit(1);
}

site.status = siteStatus;
site.lastProcessedAt = new Date().toISOString();
if (siteStatus === "error") site.errorMessage = errParts.join(" ") || "未知错误";
else delete site.errorMessage;

inbox.updatedAt = new Date().toISOString();
await writeFile(inboxPath, JSON.stringify(inbox, null, 2));
console.log(`Site ${site.name || siteId} -> ${siteStatus}`);
