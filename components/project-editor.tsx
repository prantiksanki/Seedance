"use client";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { AlertTriangle, Clapperboard, Copy, Download, Film, Plus, Trash2, XCircle } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { ACTIVE_STATES, type JobT, type ProjectT, type SceneT } from "./editor-types";
import { CharacterBible } from "./character-bible";
import { SceneCard } from "./scene-card";
import { Badge, Button, Card, Field, Input, Notice, Select, Spinner, Textarea } from "./ui";

interface Estimate { sceneCount: number; videoSeconds: number; videoCostUsd: number | null; ttsCharacters: number; ttsCost: number | null; scenesAlreadyDone: number; notes: string[] }
interface RenderT { id: string; status: string; videoUrl: string | null; srtUrl: string | null; thumbnailUrl: string | null; durationSec: number | null; error: string | null; settings: { notes?: string[]; width?: number; height?: number }; createdAt: string }

// Stable function (identity must not change between renders, or polling would restart on every render).
const pollProject = (d: { project: ProjectT } | null) => (d?.project.jobs.some((j) => ACTIVE_STATES.has(j.state)) ? 4000 : null);
const pollRenders = (d: { renders: RenderT[] } | null) => (d?.renders.some((r) => r.status === "queued" || r.status === "rendering") ? 4000 : null);

export function ProjectEditor({ id }: { id: string }) {
  const router = useRouter();
  const { data, error, loading, reload } = useApi<{ project: ProjectT }>(`/api/projects/${id}`, pollProject);
  const renders = useApi<{ renders: RenderT[] }>(`/api/projects/${id}/renders`, pollRenders);
  const [msg, setMsg] = useState<{ tone: "error" | "info" | "warn"; text: string; hint?: string } | null>(null);
  const [estimate, setEstimate] = useState<{ kind: "all" | "scene"; scene?: SceneT; est: Estimate } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [story, setStory] = useState<string | null>(null);

  const refresh = useCallback(async () => { await reload(); await renders.reload(); }, [reload, renders]);
  const fail = (e: unknown) => setMsg({ tone: "error", text: (e as Error).message, hint: (e as { hint?: string }).hint });

  if (loading) return <Spinner />;
  if (error || !data) return <Notice tone="error">{error?.message ?? "Project not found."}</Notice>;
  const p = data.project;
  const activeJob = p.jobs.find((j) => ACTIVE_STATES.has(j.state));
  const lastJob: JobT | undefined = p.jobs[0];
  const busy = Boolean(activeJob);
  const ready = p.scenes.length > 0 && p.scenes.every((s) => s.status === "completed" && s.clipUrl);
  const todo = p.scenes.filter((s) => s.status !== "completed").length;
  const planned = p.scenes.reduce((n, s) => n + s.durationSec, 0);
  const s = p.settings as { narration: { mode: string; voice: string; pace: number; uploadedAssetId?: string }; subtitles: { enabled: boolean; burnIn: boolean; fontSize: number }; music: { volume: number; assetId?: string }; keepModelAudio: boolean };

  async function saveSettings(patch: Record<string, unknown>) {
    try { await api(`/api/projects/${id}`, { method: "PATCH", json: { settings: { ...p.settings, ...patch } } }); await reload(); } catch (e) { fail(e); }
  }
  async function openEstimate(kind: "all" | "scene", scene?: SceneT) {
    setMsg(null); setConfirmed(false);
    try { const { estimate: est } = await api<{ estimate: Estimate }>(`/api/projects/${id}/estimate`); setEstimate({ kind, scene, est }); } catch (e) { fail(e); }
  }
  async function startGeneration() {
    if (!estimate) return;
    try {
      if (estimate.kind === "all") await api(`/api/projects/${id}/generate`, { method: "POST", json: { confirm: true } });
      else await api(`/api/scenes/${estimate.scene!.id}/regenerate`, { method: "POST", json: { confirm: true } });
      setEstimate(null); await refresh();
    } catch (e) { fail(e); }
  }
  async function act(fn: () => Promise<unknown>) { try { setMsg(null); await fn(); await refresh(); } catch (e) { fail(e); } }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <input aria-label="Project title" defaultValue={p.title} className="min-w-0 flex-1 rounded bg-transparent font-[family-name:var(--font-display)] text-3xl outline-offset-4" onBlur={(e) => e.target.value !== p.title && act(() => api(`/api/projects/${id}`, { method: "PATCH", json: { title: e.target.value } }))} />
          <Badge state={p.status} />
        </div>
        <p className="text-sm text-muted">{p.topic} · {p.language} · {p.aspectRatio} · {p.resolution} · target {p.targetDurationSec}s · {p.videoModel ?? "default model"}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => act(async () => { const { project } = await api<{ project: { id: string } }>(`/api/projects/${id}/duplicate`, { method: "POST" }); router.push(`/projects/${project.id}`); })}><Copy className="size-4" aria-hidden /> Duplicate</Button>
          <Button variant="danger" onClick={() => confirm("Delete this project and all of its files?") && act(async () => { await api(`/api/projects/${id}`, { method: "DELETE" }); router.push("/projects"); })}><Trash2 className="size-4" aria-hidden /> Delete</Button>
        </div>
      </header>

      {msg && <Notice tone={msg.tone}>{msg.text}{msg.hint && <span className="block opacity-80">{msg.hint}</span>}</Notice>}

      {activeJob && (
        <Card className="space-y-2" aria-live="polite">
          <div className="flex items-center justify-between"><h2 className="font-medium">{activeJob.type === "render" ? "Rendering" : "Generating"}: {activeJob.stage ?? activeJob.state.replace(/_/g, " ")}</h2><Badge state={activeJob.state} /></div>
          {activeJob.totalUnits > 0 && <>
            <div className="h-2 overflow-hidden rounded bg-surface2" role="progressbar" aria-valuemin={0} aria-valuemax={activeJob.totalUnits} aria-valuenow={activeJob.doneUnits}><div className="h-full bg-accent transition-all" style={{ width: `${(activeJob.doneUnits / activeJob.totalUnits) * 100}%` }} /></div>
            <p className="text-sm text-muted">{activeJob.doneUnits} of {activeJob.totalUnits} scene clips finished. Provider time per clip varies, so no time estimate is shown.</p>
          </>}
          <Button variant="outline" onClick={() => act(async () => { const r = await api<{ note: string }>(`/api/jobs/${activeJob.id}/cancel`, { method: "POST" }); setMsg({ tone: "info", text: r.note }); })}><XCircle className="size-4" aria-hidden /> Cancel</Button>
        </Card>
      )}
      {!activeJob && lastJob?.state === "failed" && (
        <Notice tone="error">
          <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /><div>
            <strong>Last {lastJob.type} job failed:</strong> {lastJob.error}
            {lastJob.errorHint && <span className="block opacity-80">{lastJob.errorHint}</span>}
            {lastJob.type !== "scene" && <Button className="mt-2" variant="outline" onClick={() => act(async () => { await api(`/api/jobs/${lastJob.id}/retry`, { method: "POST" }); })}>Retry (finished scenes are not regenerated)</Button>}
          </div></div>
        </Notice>
      )}

      <Card className="space-y-3">
        <h2 className="font-medium">1 · Script & scene plan</h2>
        <Field label="Narration script" hint={`Rebuilding the plan replaces all scenes and discards generated clips and audio. ${p.scenes.length ? "" : "No scenes yet."}`}>
          <Textarea lang="hi" className="min-h-32" value={story ?? p.storyText ?? ""} onChange={(e) => setStory(e.target.value)} />
        </Field>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" disabled={busy} onClick={() => { if (p.scenes.some((x) => x.clipUrl) && !confirm("This replaces every scene and deletes generated clips. Continue?")) return; void act(async () => { const r = await api<{ plan: { clipDurations: number[]; warnings: string[]; totalSec: number } }>(`/api/projects/${id}/plan`, { method: "POST", json: { storyText: story ?? p.storyText ?? "" } }); setStory(null); setMsg({ tone: r.plan.warnings.length ? "warn" : "info", text: `Plan: ${r.plan.clipDurations.length} scenes, ${r.plan.totalSec}s. ${r.plan.warnings.join(" ")}` }); }); }}><Clapperboard className="size-4" aria-hidden /> {p.scenes.length ? "Rebuild scene plan" : "Build scene plan"}</Button>
          {p.scenes.length > 0 && !p.planApproved && <Button disabled={busy} onClick={() => act(() => api(`/api/projects/${id}/plan`, { method: "POST", json: { approve: true } }))}>Approve plan</Button>}
          {p.planApproved && <Badge state="completed">Plan approved</Badge>}
        </div>
        {p.scenes.length > 0 && (
          <div>
            <div className="mb-1 flex justify-between text-xs text-muted"><span>Timeline</span><span>{planned}s planned · target {p.targetDurationSec}s</span></div>
            <div className="flex h-8 overflow-hidden rounded-lg border border-border" role="list" aria-label="Scene timeline">
              {p.scenes.map((sc, i) => <a key={sc.id} href={`#scene-${sc.id}`} role="listitem" title={`${i + 1}. ${sc.title} (${sc.durationSec}s)`} style={{ flex: sc.durationSec }} className={`grid place-items-center border-r border-background text-xs ${sc.status === "completed" ? "bg-ok/30" : sc.status === "failed" ? "bg-danger/30" : sc.status === "generating" ? "bg-accent/40" : "bg-surface2"}`}>{i + 1}</a>)}
            </div>
          </div>
        )}
      </Card>

      <CharacterBible projectId={id} characters={p.characters} onChange={refresh} />

      <Card className="space-y-4">
        <h2 className="font-medium">2 · Audio & subtitles</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Narration source"><Select value={s.narration.mode} onChange={(e) => saveSettings({ narration: { ...s.narration, mode: e.target.value } })}>
            <option value="sarvam">Sarvam AI narration</option><option value="model">Seedance-generated audio</option><option value="none">No narration</option><option value="upload">My own narration</option>
          </Select></Field>
          {s.narration.mode === "sarvam" && <Field label={`Pace ${s.narration.pace.toFixed(2)}×`}><input type="range" min={0.5} max={2} step={0.05} defaultValue={s.narration.pace} className="w-full accent-[var(--accent)]" onMouseUp={(e) => saveSettings({ narration: { ...s.narration, pace: Number((e.target as HTMLInputElement).value) } })} onKeyUp={(e) => saveSettings({ narration: { ...s.narration, pace: Number((e.target as HTMLInputElement).value) } })} /></Field>}
          {s.narration.mode === "upload" && <Field label="Narration file (WAV/MP3)" hint={s.narration.uploadedAssetId ? "A file is attached. Upload again to replace it." : "Plays from the start of the video."}>
            <Input type="file" accept="audio/wav,audio/mpeg" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const fd = new FormData(); fd.set("file", f); fd.set("kind", "narration"); fd.set("projectId", id); void act(async () => { const r = await api<{ asset: { id: string } }>("/api/assets/upload", { method: "POST", body: fd }); await saveSettings({ narration: { ...s.narration, uploadedAssetId: r.asset.id } }); }); }} /></Field>}
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.subtitles.enabled} onChange={(e) => saveSettings({ subtitles: { ...s.subtitles, enabled: e.target.checked } })} /> Subtitles from the script</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={s.subtitles.burnIn} disabled={!s.subtitles.enabled} onChange={(e) => saveSettings({ subtitles: { ...s.subtitles, burnIn: e.target.checked } })} /> Burn subtitles into video</label>
          <Field label="Subtitle size"><Input type="number" min={12} max={96} defaultValue={s.subtitles.fontSize} onBlur={(e) => saveSettings({ subtitles: { ...s.subtitles, fontSize: Number(e.target.value) } })} /></Field>
          <Field label={`Music volume ${Math.round(s.music.volume * 100)}%`} hint={s.music.assetId ? "Music attached; ducks under narration." : "No music attached."}><input type="range" min={0} max={1} step={0.05} defaultValue={s.music.volume} className="w-full accent-[var(--accent)]" onMouseUp={(e) => saveSettings({ music: { ...s.music, volume: Number((e.target as HTMLInputElement).value) } })} /></Field>
          <Field label="Background music (WAV/MP3)"><Input type="file" accept="audio/wav,audio/mpeg" onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const fd = new FormData(); fd.set("file", f); fd.set("kind", "music"); fd.set("projectId", id); void act(async () => { const r = await api<{ asset: { id: string } }>("/api/assets/upload", { method: "POST", body: fd }); await saveSettings({ music: { ...s.music, assetId: r.asset.id } }); }); }} /></Field>
        </div>
        {s.narration.mode === "sarvam" && s.keepModelAudio && <p className="text-xs text-muted">Seedance ambient audio is kept at low volume under the narration. It is not synchronized with narration.</p>}
      </Card>

      <section className="space-y-4" aria-label="Scenes">
        <div className="flex items-center justify-between">
          <h2 className="font-medium">3 · Scenes ({p.scenes.length})</h2>
          <Button variant="outline" disabled={busy} onClick={() => act(() => api(`/api/projects/${id}/scenes`, { method: "POST", json: { title: `Scene ${p.scenes.length + 1}`, durationSec: 5, narrationText: "", visualPrompt: "Describe what happens in this scene." } }))}><Plus className="size-4" aria-hidden /> Add scene</Button>
        </div>
        {p.scenes.map((sc, i) => <SceneCard key={`${sc.id}-${sc.title}-${sc.durationSec}-${sc.narrationText.length}-${sc.visualPrompt.length}`} scene={sc} index={i} total={p.scenes.length} busy={busy} onChange={refresh} onRegenerate={(x) => openEstimate("scene", x)} />)}
        {!p.scenes.length && <Card className="text-sm text-muted">No scenes yet. Build the scene plan above.</Card>}
      </section>

      <Card className="space-y-3">
        <h2 className="font-medium">4 · Generate clips</h2>
        {!p.planApproved && p.scenes.length > 0 && <Notice tone="warn">Approve the plan to enable generation.</Notice>}
        <p className="text-sm text-muted">{todo ? `${todo} of ${p.scenes.length} scenes still need clips.` : "All scenes have clips."} Completed scenes are never regenerated or re-billed unless you ask.</p>
        {estimate ? (
          <div className="space-y-3 rounded-lg border border-accent/50 bg-accent/5 p-4">
            <h3 className="font-medium">{estimate.kind === "all" ? "Confirm generation" : `Confirm regeneration of scene ${estimate.scene!.position + 1}`}</h3>
            {estimate.kind === "all" ? (
              <ul className="list-disc pl-5 text-sm">
                <li>{estimate.est.sceneCount - estimate.est.scenesAlreadyDone} clip(s) · {estimate.est.videoSeconds}s of video</li>
                <li>Video cost: {estimate.est.videoCostUsd !== null ? `about $${estimate.est.videoCostUsd.toFixed(2)} (from provider pricing)` : "unknown. The provider did not publish a usable price."}</li>
                {estimate.est.ttsCharacters > 0 && <li>Narration: {estimate.est.ttsCharacters} characters{estimate.est.ttsCost !== null ? ` (about $${estimate.est.ttsCost.toFixed(2)})` : ", cost unknown"}</li>}
              </ul>
            ) : <p className="text-sm">One new paid clip of {estimate.scene!.durationSec}s will be generated. Other scenes are untouched.</p>}
            {estimate.est.notes.map((n) => <p key={n} className="text-xs text-muted">{n}</p>)}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I understand this uses my paid OpenRouter / Sarvam credits.</label>
            <div className="flex gap-2"><Button disabled={!confirmed} onClick={startGeneration}>Start</Button><Button variant="ghost" onClick={() => setEstimate(null)}>Cancel</Button></div>
          </div>
        ) : <Button disabled={busy || !p.planApproved || !todo} onClick={() => openEstimate("all")}><Film className="size-4" aria-hidden /> {lastJob?.state === "failed" ? "Resume generation" : "Generate clips"}</Button>}
      </Card>

      <Card className="space-y-3">
        <h2 className="font-medium">5 · Render & export</h2>
        <p className="text-sm text-muted">Stitches clips, mixes audio, burns subtitles and encodes MP4 (H.264/AAC) at {p.aspectRatio}. No AI credits are used.</p>
        <Button disabled={!ready || busy} onClick={() => act(() => api(`/api/projects/${id}/render`, { method: "POST" }))}>Render video</Button>
        {!ready && p.scenes.length > 0 && <p className="text-xs text-muted">Generate all scene clips first.</p>}
        {renders.data?.renders.map((r) => (
          <div key={r.id} className="space-y-2 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between text-sm"><span>{new Date(r.createdAt).toLocaleString()}{r.durationSec ? ` · ${r.durationSec.toFixed(1)}s` : ""}{r.settings.width ? ` · ${r.settings.width}×${r.settings.height}` : ""}</span><Badge state={r.status} /></div>
            {r.error && <Notice tone="error">{r.error}</Notice>}
            {r.settings.notes?.map((n) => <p key={n} className="text-xs text-muted">{n}</p>)}
            {r.videoUrl && <>
              <video src={r.videoUrl} poster={r.thumbnailUrl ?? undefined} controls className="max-h-[480px] w-full rounded-lg bg-black" />
              <div className="flex gap-2"><a href={`${r.videoUrl}${r.videoUrl.includes("?") ? "&" : "?"}download=1`}><Button variant="outline"><Download className="size-4" aria-hidden /> MP4</Button></a>{r.srtUrl && <a href={`${r.srtUrl}${r.srtUrl.includes("?") ? "&" : "?"}download=1`}><Button variant="outline"><Download className="size-4" aria-hidden /> SRT</Button></a>}</div>
            </>}
          </div>
        ))}
      </Card>
    </div>
  );
}
