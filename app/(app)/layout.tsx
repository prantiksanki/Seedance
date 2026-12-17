import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { Shell } from "@/components/shell";

async function Guard({ children }: { children: React.ReactNode }) {
  let user = null;
  try {
    user = await getUser();
  } catch {
    // Database unreachable: send to the setup page, which explains how to fix it.
    redirect("/setup");
  }
  if (!user) redirect("/login");
  return <Shell email={user.email}>{children}</Shell>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="p-10 text-muted">Loading…</div>}>
      <Guard>{children}</Guard>
    </Suspense>
  );
}
