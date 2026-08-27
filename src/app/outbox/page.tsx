import { redirect } from "next/navigation";

/** 兼容旧链接：合并到首页客户端 Tab，避免整页跳转 */
export default async function OutboxPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const params = await searchParams;
  const qs = new URLSearchParams({ tab: "outbox" });
  if (params.filter) qs.set("filter", params.filter);
  redirect(`/?${qs.toString()}`);
}
