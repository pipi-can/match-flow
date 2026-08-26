import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { defaultExportFilename, jobsToMarkdown } from "@/lib/export-outbox-md";
import { MIN_OUTBOX_MATCH_SCORE, readOutbox } from "@/lib/storage";

export const dynamic = "force-dynamic";

const EXPORT_DIR = path.join(process.cwd(), "data", "exports");

/** 生成 Markdown 并可选写入 data/exports（供 Agent 备份） */
async function buildExport() {
  const outbox = await readOutbox();
  const jobs = outbox.jobs.filter((j) => j.matchScore >= MIN_OUTBOX_MATCH_SCORE);
  if (jobs.length === 0) {
    return null;
  }
  const filename = defaultExportFilename();
  const content = jobsToMarkdown(jobs);
  await fs.mkdir(EXPORT_DIR, { recursive: true });
  await fs.writeFile(path.join(EXPORT_DIR, filename), content, "utf-8");
  return { filename, content, count: jobs.length };
}

/** 浏览器单次下载：返回完整 Markdown 文件 */
export async function GET() {
  const result = await buildExport();
  if (!result) {
    return NextResponse.json({ error: "暂无匹配岗位可导出（需 ≥60 分）" }, { status: 400 });
  }

  const encoded = encodeURIComponent(result.filename);
  return new NextResponse(result.content, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename*=UTF-8''${encoded}`,
      "Cache-Control": "no-store",
    },
  });
}

/** 仅服务端备份，不触发浏览器下载 */
export async function POST() {
  const result = await buildExport();
  if (!result) {
    return NextResponse.json({ error: "暂无匹配岗位可导出（需 ≥60 分）" }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    filename: result.filename,
    count: result.count,
    path: `data/exports/${result.filename}`,
  });
}
