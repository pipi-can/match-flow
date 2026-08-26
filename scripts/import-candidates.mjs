#!/usr/bin/env node
/** 从 scan-candidates 筛选影像/IQ 方向新公司已写入 outbox */
import { readFile } from "fs/promises";
import { execSync } from "child_process";

const inbox = JSON.parse(await readFile("data/inbox.json", "utf8"));
const candidates = JSON.parse(await readFile("data/scan-candidates.json", "utf8"));
const outbox = JSON.parse(await readFile("data/outbox.json", "utf8"));
const existingNames = outbox.jobs.map((j) => j.company);

const IMAGE_KEYS =
  /图像|影像|相机|camera|iq|画质|光学|isp|sensor|模组|测试|评测|多媒体|显示|机器视觉|视频|摄像|IPC/i;

const picks = [
  {
    match: (c) => c.company.includes("全志"),
    score: 79,
    analysis:
      "全志科技主控芯片覆盖多媒体与影像 ISP 链路。你在 RK3576 平台固件 IQ 调试、ISP 全链路与 sensor 增益调优经验，与全志影像/多媒体验证方向部分对口。",
    dept: "芯片/多媒体",
  },
  {
    match: (c) => /TP-Link|联洲/i.test(c.company + c.title),
    score: 84,
    analysis:
      "TP-Link 网络摄像机与 IPC 产品线。你的 Camera 客观&主观测试标准、Imatest 11 项 IQ 量化及固件刷入后功能验证经验，适合 IPC 画质测试工程师。",
    dept: "网络摄像/IPC",
  },
  {
    match: (c) => c.company.includes("海信"),
    score: 76,
    analysis:
      "海信商显与电视画质体系。你的色彩还原、动态范围、低照度场景评测与主观四维度打分经验，可迁移至显示/电视类 IQ 验证岗。",
    dept: "显示/画质",
  },
  {
    match: (c) => c.company.includes("安克"),
    score: 77,
    analysis:
      "安克创新消费影像与智能影像硬件。你的运动相机 Falcon 固件 IQ 测试、多场景主观矩阵与 Imatest 客观流程，与安克影像类产品画质验证方向匹配。",
    dept: "消费影像",
  },
  {
    match: (c) => /唯捷创芯|vanchip/i.test(c.company + (c.directLink || "")),
    score: 68,
    analysis:
      "射频前端芯片公司，影像关联度一般；如有测试/验证类岗位可备选。",
    dept: "芯片",
  },
];

const added = [];
for (const pick of picks) {
  const c = candidates.find(pick.match);
  if (!c) continue;
  if (existingNames.some((n) => n.includes(c.company.slice(0, 2)) || c.company.includes(n.slice(0, 2)))) {
    console.log("skip dup", c.company);
    continue;
  }
  const job = {
    company: c.company,
    title: c.title.slice(0, 80),
    directLink: c.directLink,
    portalLink: c.directLink,
    publishDate: c.publishDate,
    matchScore: pick.score,
    matchAnalysis: pick.analysis,
    sourceSiteId: c.sourceSiteId,
    sourceSiteName: c.sourceSiteName,
    sourceUrl: c.sourceUrl,
    location: c.location || "",
    department: pick.dept,
  };
  const payload = JSON.stringify(job).replace(/'/g, "'\\''");
  execSync(`node scripts/add-job.mjs '${payload}'`, { stdio: "inherit" });
  added.push(c.company);
}
console.log("Added:", added.join(", ") || "none");
