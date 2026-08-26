#!/usr/bin/env node
/**
 * Round 1 结果仅保存在 scan-candidates.json，不写入 Outbox。
 * Outbox 只存二次解析后 matchScore ≥ 60 的条目。
 */
import { readFile } from "fs/promises";

const candidates = JSON.parse(await readFile("data/scan-candidates.json", "utf8"));

console.log(`待解析队列：${candidates.length} 家公司（data/scan-candidates.json）`);
console.log("Outbox 不在此步骤写入。请运行：node scripts/resolve-position-links.mjs");
