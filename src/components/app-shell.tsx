import Link from "next/link";
import { cn } from "@/lib/utils";

interface AppShellProps {
  active: "inbox" | "outbox";
  children: React.ReactNode;
}

const navItems = [
  { href: "/", label: "Inbox", key: "inbox" as const },
  { href: "/outbox", label: "Outbox", key: "outbox" as const },
];

export function AppShell({ active, children }: AppShellProps) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-8 md:px-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">秋招岗位收集工作流</h1>
        <p className="text-muted-foreground text-sm">
          Inbox 录入简历与收集网站，Outbox 查看 Agent 筛选后的匹配岗位
        </p>
      </header>

      <nav className="bg-muted grid w-full max-w-md grid-cols-2 rounded-lg p-[3px]">
        {navItems.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className={cn(
              "inline-flex h-8 items-center justify-center rounded-md px-3 text-sm font-medium transition-colors",
              active === item.key
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div>{children}</div>

      <footer className="text-muted-foreground border-t pt-4 text-xs">
        数据保存在 <code className="text-foreground">data/inbox.json</code> 与{" "}
        <code className="text-foreground">data/outbox.json</code>。工作流说明见{" "}
        <Link href="/workflow" className="text-primary underline-offset-4 hover:underline">
          /workflow
        </Link>
        。
      </footer>
    </main>
  );
}
