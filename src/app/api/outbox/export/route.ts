import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { defaultExportFilename, jobsToMarkdown } from "@/lib/export-outbox-md";
import { readOutbox } from "@/lib/storage";

const EXPORT_DIR = path.join(process.cwd(), "data", "exports");

export async function POST() {
  const outbox = await readOutbox();
  const jobs = outbox.jobs.filter((j) => j.matchScore >= 60);
  if (jobs.length === 0) {
    return NextResponse.json({ error: "暂无匹配岗位可导出（需 ≥60 分）" }, { status: 400 });
  }

  const filename = defaultExportFilename();
  await fs.mkdir(EXPORT_DIR, { recursive: true });
  const filePath = path.join(EXPORT_DIR, filename);
  await fs.writeFile(filePath, jobsToMarkdown(jobs), "utf-8");

  return NextResponse.json({
    ok: true,
    filename,
    path: `data/exports/${filename}`,
  });
}
