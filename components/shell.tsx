"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FolderKanban, Film, Image as ImageIcon, LayoutDashboard, LogOut, Settings, Sparkles, Wrench } from "lucide-react";
import { BRAND } from "@/lib/brand";
import { api } from "@/lib/client";
import { cx } from "./ui";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/studio", label: "Create video", icon: Sparkles },
  { href: "/projects", label: "Projects", icon: FolderKanban },
  { href: "/assets", label: "Assets", icon: ImageIcon },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/setup", label: "Setup & health", icon: Wrench },
];

export function Shell({ email, children }: { email: string; children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-border bg-surface md:w-60 md:shrink-0 md:border-b-0 md:border-r">
        <div className="flex items-center gap-2 px-5 py-4">
          <span className="grid size-9 place-items-center rounded-lg bg-accent text-lg text-accentfg" aria-hidden>{BRAND.mark}</span>
          <div>
            <div className="font-[family-name:var(--font-display)] text-lg leading-tight">{BRAND.name}</div>
            <div className="text-xs text-muted">{BRAND.tagline}</div>
          </div>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={path.startsWith(href) ? "page" : undefined} className={cx("flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm hover:bg-surface2", path.startsWith(href) && "bg-surface2 font-medium text-accent")}>
              <Icon className="size-4" aria-hidden /> {label}
            </Link>
          ))}
        </nav>
        <div className="hidden px-5 py-4 text-xs text-muted md:block">
          <div className="truncate">{email}</div>
          <button className="mt-2 inline-flex items-center gap-1 hover:text-foreground" onClick={async () => { await api("/api/auth/logout", { method: "POST" }); router.push("/login"); }}>
            <LogOut className="size-3" aria-hidden /> Sign out
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 md:px-10 md:py-8">{children}</main>
    </div>
  );
}

export { Film };
