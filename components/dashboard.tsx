"use client";
import Link from "next/link";
import { AlertTriangle, Plus } from "lucide-react";
import { useApi } from "@/lib/client";
import { TEMPLATES } from "@/lib/planning/templates";
import { Badge, Button, Card, Notice, Spinner } from "./ui";

interface Project { id: string; title: string; status: string; targetDurationSec: number; aspectRatio: string; updatedAt: string; _count: { scenes: number } }
interface Job { id: string; type: string; state: string; stage: string | null; progress: number | null; error: string | null; errorHint: string | null; project: { id: string; title: string } }
interface Setup { generationReady: boolean }

const ACTIVE = new Set(["queued", "planning", "generating_script", "generating_audio", "generating_scenes", "processing_video", "rendering"]);
const pollJobs = (d: { jobs: Job[] } | null) => (d?.jobs.some((j) => ACTIVE.has(j.state)) ? 4000 : null);

export function Dashboard() {
  const projects = useApi<{ projects: Project[] }>("/api/projects");
  const jobs = useApi<{ jobs: Job[] }>("/api/jobs", pollJobs);
  const assets = useApi<{ assets: { kind: string }[] }>("/api/assets?kind=export");
  const setup = useApi<Setup>("/api/setup");
  const failed = jobs.data?.jobs.filter((j) => j.state === "failed").slice(0, 5) ?? [];
  const running = jobs.data?.jobs.filter((j) => ACTIVE.has(j.state)) ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-3xl">Jai Shri Krishna 🙏</h1>
          <p className="text-muted">Plan, narrate and render devotional animations scene by scene.</p>
        </div>
        <Link href="/studio"><Button><Plus className="size-4" aria-hidden /> New video</Button></Link>
      </header>

      {setup.data && !setup.data.generationReady && (
        <Notice tone="demo">
          <strong>Setup mode.</strong> Provider keys or services are missing, so real video generation is disabled. Planning and editing still work. <Link href="/setup" className="underline">See what is missing</Link>.
        </Notice>
      )}

      <section aria-label="Totals" className="grid gap-4 sm:grid-cols-3">
        <Card><div className="text-sm text-muted">Projects</div><div className="text-3xl font-semibold">{projects.data?.projects.length ?? "–"}</div></Card>
        <Card><div className="text-sm text-muted">Exported videos</div><div className="text-3xl font-semibold">{assets.data?.assets.length ?? "–"}</div></Card>
        <Card><div className="text-sm text-muted">Running jobs</div><div className="text-3xl font-semibold">{jobs.data ? running.length : "–"}</div></Card>
      </section>

      {failed.length > 0 && (
        <section aria-label="Failed jobs" className="space-y-2">
          <h2 className="flex items-center gap-2 text-lg font-medium"><AlertTriangle className="size-5 text-danger" aria-hidden /> Needs attention</h2>
          {failed.map((j) => (
            <Notice key={j.id} tone="error">
              <Link href={`/projects/${j.project.id}`} className="font-medium underline">{j.project.title}</Link> · {j.type}: {j.error ?? "Failed"}
              {j.errorHint && <span className="block opacity-80">{j.errorHint}</span>}
            </Notice>
          ))}
        </section>
      )}

      <section aria-label="Quick start" className="space-y-3">
        <h2 className="text-lg font-medium">Quick start templates</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {TEMPLATES.map((t) => (
            <Link key={t.id} href={`/studio?template=${t.id}`} className="group rounded-xl border border-border bg-surface p-4 transition hover:border-accent">
              <div className="mb-3 grid h-20 place-items-center rounded-lg bg-gradient-to-br from-accent/30 to-gold/10 text-3xl" aria-hidden>ॐ</div>
              <div className="font-medium group-hover:text-accent">{t.title}</div>
              <div className="mt-1 text-xs text-muted">{t.topic}</div>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-label="Recent projects" className="space-y-3">
          <h2 className="text-lg font-medium">Recent projects</h2>
          {projects.loading ? <Spinner /> : projects.data?.projects.length ? (
            <Card className="divide-y divide-border p-0">
              {projects.data.projects.slice(0, 6).map((p) => (
                <Link key={p.id} href={`/projects/${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface2">
                  <div className="min-w-0"><div className="truncate font-medium">{p.title}</div><div className="text-xs text-muted">{p._count.scenes} scenes · {p.targetDurationSec}s · {p.aspectRatio}</div></div>
                  <Badge state={p.status} />
                </Link>
              ))}
            </Card>
          ) : <Card className="text-sm text-muted">No projects yet. Start with a template above.</Card>}
        </section>

        <section aria-label="Generation jobs" className="space-y-3">
          <h2 className="text-lg font-medium">Generation jobs</h2>
          {jobs.data?.jobs.length ? (
            <Card className="divide-y divide-border p-0">
              {jobs.data.jobs.slice(0, 6).map((j) => (
                <div key={j.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3"><span className="truncate text-sm font-medium">{j.project.title} · {j.type}</span><Badge state={j.state} /></div>
                  {j.progress !== null && ACTIVE.has(j.state) && <div className="mt-2 h-1.5 overflow-hidden rounded bg-surface2" role="progressbar" aria-valuenow={Math.round(j.progress * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-accent" style={{ width: `${j.progress * 100}%` }} /></div>}
                  {j.stage && ACTIVE.has(j.state) && <div className="mt-1 text-xs text-muted">{j.stage}</div>}
                </div>
              ))}
            </Card>
          ) : <Card className="text-sm text-muted">No jobs yet.</Card>}
        </section>
      </div>
    </div>
  );
}
