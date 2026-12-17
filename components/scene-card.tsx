"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, RefreshCw, Save, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import type { SceneT } from "./editor-types";
import { Badge, Button, Card, Field, Input, Notice, Select, Textarea } from "./ui";

export function SceneCard({ scene, index, total, busy, onChange, onRegenerate }: { scene: SceneT; index: number; total: number; busy: boolean; onChange: () => void; onRegenerate: (s: SceneT) => void }) {
  const [draft, setDraft] = useState(scene);
  const [err, setErr] = useState<string | null>(null);
  const dirty = (["title", "durationSec", "narrationText", "visualPrompt", "negativePrompt", "cameraMovement", "transition"] as const).some((k) => draft[k] !== scene[k]);
  const last = scene.generations[0];

  async function run(fn: () => Promise<unknown>) {
    setErr(null);
    try { await fn(); onChange(); } catch (e) { setErr((e as Error).message); }
  }
  const save = () => run(() => api(`/api/scenes/${scene.id}`, { method: "PATCH", json: { title: draft.title, durationSec: Number(draft.durationSec), narrationText: draft.narrationText, visualPrompt: draft.visualPrompt, negativePrompt: draft.negativePrompt || null, cameraMovement: draft.cameraMovement || null, transition: draft.transition } }));

  return (
    <Card className="grid gap-4 lg:grid-cols-[220px_1fr]" id={`scene-${scene.id}`}>
      <div className="space-y-2">
        <div className="aspect-video overflow-hidden rounded-lg bg-surface2">
          {scene.clipUrl ? <video src={scene.clipUrl} controls preload="metadata" className="size-full object-contain" aria-label={`Scene ${index + 1} clip`} /> : <div className="grid size-full place-items-center px-2 text-center text-xs text-muted">{scene.status === "generating" ? "Generating…" : "No clip yet"}</div>}
        </div>
        <div className="flex items-center justify-between"><Badge state={scene.status} />{last?.cost != null && <span className="text-xs text-muted">${last.cost.toFixed(2)}</span>}</div>
        {scene.narrationUrl && <audio src={scene.narrationUrl} controls className="h-8 w-full" aria-label={`Scene ${index + 1} narration`} />}
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Scene {index + 1}</h3>
          <div className="flex gap-1">
            <Button variant="ghost" disabled={busy || index === 0} aria-label="Move up" onClick={() => run(() => api(`/api/scenes/${scene.id}/reorder`, { method: "POST", json: { position: index - 1 } }))}><ArrowUp className="size-4" /></Button>
            <Button variant="ghost" disabled={busy || index === total - 1} aria-label="Move down" onClick={() => run(() => api(`/api/scenes/${scene.id}/reorder`, { method: "POST", json: { position: index + 1 } }))}><ArrowDown className="size-4" /></Button>
            <Button variant="ghost" disabled={busy} aria-label="Duplicate scene" onClick={() => run(() => api(`/api/scenes/${scene.id}/duplicate`, { method: "POST" }))}><Copy className="size-4" /></Button>
            <Button variant="danger" disabled={busy} aria-label="Delete scene" onClick={() => confirm("Delete this scene and its clip?") && run(() => api(`/api/scenes/${scene.id}`, { method: "DELETE" }))}><Trash2 className="size-4" /></Button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1fr_110px_130px]">
          <Field label="Title"><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
          <Field label="Seconds"><Input type="number" min={1} max={60} value={draft.durationSec} onChange={(e) => setDraft({ ...draft, durationSec: Number(e.target.value) })} /></Field>
          <Field label="Transition out"><Select value={draft.transition} onChange={(e) => setDraft({ ...draft, transition: e.target.value })}><option>cut</option><option>dissolve</option><option>fade</option><option>wipe</option></Select></Field>
        </div>
        <Field label="Narration" hint="Spoken text and subtitles. Editing it discards this scene's synthesized audio."><Textarea value={draft.narrationText} onChange={(e) => setDraft({ ...draft, narrationText: e.target.value })} lang="hi" /></Field>
        <Field label="Visual prompt"><Textarea value={draft.visualPrompt} onChange={(e) => setDraft({ ...draft, visualPrompt: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Camera movement"><Input value={draft.cameraMovement ?? ""} onChange={(e) => setDraft({ ...draft, cameraMovement: e.target.value })} /></Field>
          <Field label="Avoid (negative prompt)"><Input value={draft.negativePrompt ?? ""} onChange={(e) => setDraft({ ...draft, negativePrompt: e.target.value })} /></Field>
        </div>
        {(last?.error && scene.status === "failed") && <Notice tone="error">{last.error}</Notice>}
        {err && <Notice tone="error">{err}</Notice>}
        <div className="flex flex-wrap gap-2">
          <Button onClick={save} disabled={!dirty || busy}><Save className="size-4" aria-hidden /> Save changes</Button>
          <Button variant="outline" onClick={() => onRegenerate(scene)} disabled={dirty || busy}><RefreshCw className="size-4" aria-hidden /> {scene.clipUrl ? "Regenerate this scene" : "Generate this scene"}</Button>
          {dirty && <span className="self-center text-xs text-muted">Save before generating.</span>}
        </div>
      </div>
    </Card>
  );
}
