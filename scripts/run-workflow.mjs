#!/usr/bin/env node
/**
 * 本地一键跑完 Round1 扫描 + Round2 解析匹配。
 * 由 Web「开始扫描」按钮 spawn 调用。
 */
import { spawn } from "child_process";
import { readFile, writeFile } from "fs/promises";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const statusPath = join(root, "data", "workflow-run.json");
const MAX_LOG_LINES = 200;

async function readStatus() {
  try {
    return JSON.parse(await readFile(statusPath, "utf-8"));
  } catch {
    return {};
  }
}

async function patchStatus(patch) {
  const cur = await readStatus();
  const next = { ...cur, ...patch, updatedAt: new Date().toISOString() };
  await writeFile(statusPath, JSON.stringify(next, null, 2));
}

async function appendLog(line) {
  const text = String(line).replace(/\r/g, "").trimEnd();
  if (!text) return;
  const cur = await readStatus();
  const log = [...(cur.log ?? []), ...text.split("\n").filter(Boolean)];
  if (log.length > MAX_LOG_LINES) log.splice(0, log.length - MAX_LOG_LINES);
  await patchStatus({ log });
  for (const l of text.split("\n").filter(Boolean)) console.log(l);
}

function runNode(script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(root, "scripts", script), ...args], {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, FORCE_COLOR: "0" },
    });
    child.stdout.on("data", (d) => void appendLog(d.toString()));
    child.stderr.on("data", (d) => void appendLog(d.toString()));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${script} 退出码 ${code}`));
    });
  });
}

async function markSites(inbox, siteStatus) {
  for (const site of inbox.sites) {
    if (site.status === "done" && siteStatus === "processing") continue;
    await runNode("update-site-status.mjs", [site.id, siteStatus]);
  }
}

async function main() {
  await patchStatus({
    status: "running",
    phase: "准备中",
    error: null,
    log: [],
    startedAt: new Date().toISOString(),
    finishedAt: null,
  });

  const inbox = JSON.parse(await readFile(join(root, "data", "inbox.json"), "utf-8"));

  try {
    await appendLog("=== 开始扫描 ===");
    await runNode("update-inbox-status.mjs", ["running"]);
    await patchStatus({ phase: "清空旧 Outbox" });
    await runNode("clear-outbox.mjs");

    await patchStatus({ phase: "Round 1：拉取校招公告" });
    await markSites(inbox, "processing");
    await runNode("scan-sources.mjs");
    await markSites(inbox, "done");

    await patchStatus({ phase: "Round 2：进官网读 JD 并匹配（较久，请耐心等待）" });
    const cpus = Math.max(2, Math.min(4, (await import("os")).default.cpus().length));
    await runNode("resolve-position-links.mjs", [
      "--workers",
      String(Math.max(1, cpus - 1)),
      "--concurrency",
      "12",
    ]);

    await runNode("update-inbox-status.mjs", ["completed"]);
    await appendLog("=== 扫描完成，请到 Outbox 查看结果 ===");
    await patchStatus({
      status: "completed",
      phase: "已完成",
      finishedAt: new Date().toISOString(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await appendLog(`错误: ${msg}`);
    await runNode("update-inbox-status.mjs", ["idle"]).catch(() => {});
    await patchStatus({
      status: "failed",
      phase: "失败",
      error: msg,
      finishedAt: new Date().toISOString(),
    });
    process.exit(1);
  }
}

main();
