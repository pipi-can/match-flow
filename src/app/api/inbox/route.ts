import { NextResponse } from "next/server";
import { readInbox, writeInbox } from "@/lib/storage";
import type { InboxData } from "@/lib/types";

export async function GET() {
  const inbox = await readInbox();
  return NextResponse.json(inbox);
}

export async function PUT(request: Request) {
  const body = (await request.json()) as InboxData;
  await writeInbox(body);
  return NextResponse.json({ ok: true });
}
