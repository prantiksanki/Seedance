"use client";
import Link from "next/link";
import { useState } from "react";
import { Download, Trash2 } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { Badge, Button, Card, Input, Notice, Select, Spinner } from "./ui";

interface Asset { id: string; kind: string; name: string; mimeType: string; sizeBytes: number; durationSec: number | null; url: string; createdAt: string; project: { id: string; title: string } | null }
const KINDS = ["reference_image", "character_reference", "scene_clip", "narration", "music", "export", "thumbnail", "subtitle"];
const mb = (n: number) => (n / 1048576).toFixed(1);

function Preview({ a }: { a: Asset }) {
  if (a.mimeType.startsWith("image/")) return <img src={a.url} alt={a.name} className="h-40 w-full rounded-lg bg-surface2 object-cover" loading="lazy" />;
  if (a.mimeType.startsWith("video/")) return <video src={a.url} controls preload="metadata" className="h-40 w-full rounded-lg bg-black object-contain" />;
  if (a.mimeType.startsWith("audio/")) return <div className="grid h-40 place-items-center rounded-lg bg-surface2 px-3"><audio src={a.url} controls className="w-full" /></div>;
  return <div className="grid h-40 place-items-center rounded-lg bg-surface2 text-sm text-muted">{a.mimeType}</div>;
}

export function AssetsLibrary() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const { data, loading, error, reload } = useApi<{ assets: Asset[] }>(`/api/assets?${new URLSearchParams({ ...(q ? { q } : {}), ...(kind ? { kind } : {}) })}`);
  const [msg, setMsg] = useState<string | null>(null);

  async function del(a: Asset) {
    if (!confirm(`Delete “${a.name}”? Scenes that use it will lose it.`)) return;
    try { await api(`/api/assets/${a.id}`, { method: "DELETE" }); await reload(); } catch (e) { setMsg((e as Error).message); }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Assets</h1>
      <div className="flex flex-wrap gap-3">
        <Input className="max-w-xs" placeholder="Search by name…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search assets" />
        <Select className="max-w-48" value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Filter by type"><option value="">All types</option>{KINDS.map((k) => <option key={k} value={k}>{k.replace(/_/g, " ")}</option>)}</Select>
      </div>
      {msg && <Notice tone="error">{msg}</Notice>}
      {error && <Notice tone="error">{error.message}</Notice>}
      {loading ? <Spinner /> : !data?.assets.length ? <Card className="text-muted">No assets found.</Card> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.assets.map((a) => (
            <Card key={a.id} className="space-y-2 p-3">
              <Preview a={a} />
              <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-sm font-medium" title={a.name}>{a.name}</div><div className="text-xs text-muted">{mb(a.sizeBytes)} MB{a.durationSec ? ` · ${a.durationSec.toFixed(1)}s` : ""}</div></div><Badge>{a.kind.replace(/_/g, " ")}</Badge></div>
              {a.project && <Link href={`/projects/${a.project.id}`} className="block truncate text-xs text-accent underline">{a.project.title}</Link>}
              <div className="flex gap-2">
                <a href={`${a.url}${a.url.includes("?") ? "&" : "?"}download=1`}><Button variant="outline"><Download className="size-4" aria-hidden /> Download</Button></a>
                <Button variant="danger" onClick={() => del(a)} aria-label={`Delete ${a.name}`}><Trash2 className="size-4" aria-hidden /></Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
