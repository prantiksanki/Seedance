import Link from "next/link";
import { SetupChecks } from "@/components/setup-checks";
import { BRAND } from "@/lib/brand";

export const metadata = { title: "Setup & health" };

export default function SetupPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div className="flex items-center justify-between">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">{BRAND.short} setup</h1>
        <Link href="/dashboard" className="text-sm text-accent underline">Back to app</Link>
      </div>
      <SetupChecks />
      <section className="space-y-3 rounded-xl border border-border bg-surface p-5 text-sm">
        <h2 className="text-lg font-medium">How to configure</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Copy <code className="rounded bg-surface2 px-1">.env.example</code> to <code className="rounded bg-surface2 px-1">.env</code> on the server.</li>
          <li>Start the backing services: <code className="rounded bg-surface2 px-1">docker compose up -d</code>, then <code className="rounded bg-surface2 px-1">npx prisma migrate deploy</code>.</li>
          <li>Set <code className="rounded bg-surface2 px-1">OPENROUTER_API_KEY</code> (video) and <code className="rounded bg-surface2 px-1">SARVAM_API_KEY</code> (narration). Keys are read only on the server and are never sent to the browser.</li>
          <li>Run the worker in a separate terminal: <code className="rounded bg-surface2 px-1">npm run worker</code>. Generation jobs only run while it is up.</li>
          <li>Restart the web app and reload this page.</li>
        </ol>
        <p className="text-muted">Until provider keys are set the app runs in setup mode: you can plan projects and edit scripts, but no video is generated and nothing is mocked as a real generation.</p>
      </section>
    </div>
  );
}
