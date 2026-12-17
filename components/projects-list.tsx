"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { Badge, Button, Card, Notice, Spinner } from "./ui";

interface Project { id: string; title: string; topic: string; status: string; targetDurationSec: number; aspectRatio: string; updatedAt: string; _count: { scenes: number } }

export function ProjectsList() {
  const router = useRouter();
  const { data, loading, error, reload } = useApi<{ projects: Project[] }>("/api/projects");
  const [msg, setMsg] = useState<string | null>(null);

  async function dup(id: string) {
    try { const { project } = await api<{ project: { id: string } }>(`/api/projects/${id}/duplicate`, { method: "POST" }); router.push(`/projects/${project.id}`); }
    catch (e) { setMsg((e as Error).message); }
  }
  async function del(p: Project) {
    if (!confirm(`Delete “${p.title}” and all of its clips, audio and exports? This cannot be undone.`)) return;
    try { await api(`/api/projects/${p.id}`, { method: "DELETE" }); await reload(); }
    catch (e) { setMsg((e as Error).message); }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="font-[family-name:var(--font-display)] text-3xl">Projects</h1>
        <Link href="/studio"><Button><Plus className="size-4" aria-hidden /> New video</Button></Link>
      </header>
      {msg && <Notice tone="error">{msg}</Notice>}
      {error && <Notice tone="error">{error.message}</Notice>}
      {loading ? <Spinner /> : !data?.projects.length ? <Card className="text-muted">No projects yet.</Card> : (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.projects.map((p) => (
            <Card key={p.id} className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <Link href={`/projects/${p.id}`} className="min-w-0 font-medium hover:text-accent"><span className="block truncate">{p.title}</span></Link>
                <Badge state={p.status} />
              </div>
              <p className="line-clamp-2 text-sm text-muted">{p.topic}</p>
              <div className="text-xs text-muted">{p._count.scenes} scenes · {p.targetDurationSec}s · {p.aspectRatio} · updated {new Date(p.updatedAt).toLocaleString()}</div>
              <div className="mt-auto flex gap-2">
                <Link href={`/projects/${p.id}`}><Button variant="outline">Open</Button></Link>
                <Button variant="ghost" onClick={() => dup(p.id)} aria-label={`Duplicate ${p.title}`}><Copy className="size-4" aria-hidden /></Button>
                <Button variant="danger" onClick={() => del(p)} aria-label={`Delete ${p.title}`}><Trash2 className="size-4" aria-hidden /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
