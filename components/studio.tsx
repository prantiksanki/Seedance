"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Play } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { planDurations } from "@/lib/planning/duration-planner";
import { CHARACTER_PRESETS, TEMPLATES } from "@/lib/planning/templates";
import { STYLE_PRESETS } from "@/lib/planning/prompt-builder";
import { validateRequest } from "@/lib/providers/video/capabilities";
import type { VideoModelCapabilities } from "@/lib/providers/video/types";
import { DURATION_PRESETS } from "@/lib/settings";
import { Button, Card, Field, Input, Notice, Select, Spinner, Textarea } from "./ui";

const LANGS: [string, string][] = [["hi-IN", "Hindi"], ["en-IN", "English (India)"], ["bn-IN", "Bengali"], ["gu-IN", "Gujarati"], ["kn-IN", "Kannada"], ["ml-IN", "Malayalam"], ["mr-IN", "Marathi"], ["od-IN", "Odia"], ["pa-IN", "Punjabi"], ["ta-IN", "Tamil"], ["te-IN", "Telugu"]];
const fmt = (s: number) => (s < 60 ? `${s} seconds` : s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)}m ${s % 60}s`);

interface FormValues {
  title: string; topic: string; brief: string; storyText: string; deities: string[]; language: string;
  durationChoice: string; customDuration: number; aspectRatio: "16:9" | "9:16" | "1:1"; resolution: "480p" | "720p" | "1080p";
  fps: number; style: string; videoModel: string; narrationMode: "sarvam" | "model" | "none" | "upload"; voice: string; pace: number;
  subtitles: boolean; burnIn: boolean; fontSize: number; musicVolume: number; keepModelAudio: boolean; draftMode: boolean; seed: string;
}

interface ModelsResp { configured: boolean; defaultModel: string; models: VideoModelCapabilities[]; message?: string }
interface VoicesResp { configured: boolean; voices: { id: string; label: string }[] }
interface Defaults { defaults: { language: string; aspectRatio: "16:9" | "9:16" | "1:1"; resolution: "480p" | "720p" | "1080p"; voice: string; videoModel?: string } }

async function upload(file: File, kind: string, projectId: string) {
  const fd = new FormData();
  fd.set("file", file);
  fd.set("kind", kind);
  fd.set("projectId", projectId);
  return api<{ asset: { id: string } }>("/api/assets/upload", { method: "POST", body: fd });
}

export function Studio() {
  const prefs = useApi<Defaults>("/api/settings");
  if (prefs.loading) return <Spinner />;
  return <StudioForm defaults={prefs.data?.defaults} />;
}

function StudioForm({ defaults }: { defaults?: Defaults["defaults"] }) {
  const router = useRouter();
  const sp = useSearchParams();
  const template = TEMPLATES.find((t) => t.id === sp.get("template"));
  const models = useApi<ModelsResp>("/api/providers/video/models");
  const voices = useApi<VoicesResp>("/api/providers/speech/voices");
  const [error, setError] = useState<{ message: string; hint?: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [refs, setRefs] = useState<File[]>([]);
  const [music, setMusic] = useState<File | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  const { register, control, watch, handleSubmit, formState: { errors } } = useForm<FormValues>({
    defaultValues: {
      title: template?.title ?? "", topic: template?.topic ?? "", brief: "", storyText: "", deities: template ? [template.deity] : [],
      language: defaults?.language ?? "hi-IN", durationChoice: String(template?.durationSec ?? 60), customDuration: 45,
      aspectRatio: defaults?.aspectRatio ?? "16:9", resolution: defaults?.resolution ?? "720p", fps: 24, style: "2d-devotional",
      videoModel: defaults?.videoModel ?? "", narrationMode: "sarvam", voice: defaults?.voice ?? "shubh", pace: 1,
      subtitles: true, burnIn: true, fontSize: 40, musicVolume: 0.25, keepModelAudio: false, draftMode: false, seed: "",
    },
  });

  const v = watch();
  const targetSec = v.durationChoice === "custom" ? Number(v.customDuration) || 0 : Number(v.durationChoice);
  const modelId = v.videoModel || models.data?.defaultModel || "";
  const caps = models.data?.models.find((m) => m.id === modelId);

  const analysis = useMemo(() => {
    if (!caps) return null;
    // Resolution/aspect issues are checked against the chosen model; duration is solved by the planner.
    const issues = validateRequest({ model: modelId, resolution: v.resolution, aspectRatio: v.aspectRatio, generateAudio: v.narrationMode === "model" }, caps);
    let plan = null, planError: string | null = null;
    try {
      if (targetSec >= 5) plan = planDurations({ targetSec, supportedDurations: caps.supportedDurations, maxScenes: 60, maxStretch: 1.15 });
    } catch (e) { planError = (e as Error).message; }
    return { issues, plan, planError };
  }, [caps, modelId, v.resolution, v.aspectRatio, v.narrationMode, targetSec]);

  async function preview() {
    setPreviewing(true);
    setError(null);
    try {
      const sample = v.language === "hi-IN" ? "जय श्री कृष्ण। यह एक छोटी सी कथा है।" : "Jai Shri Krishna. This is a short devotional story.";
      const res = await fetch("/api/providers/speech/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: sample, languageCode: v.language, voice: v.voice, pace: Number(v.pace) }) });
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw Object.assign(new Error(j.error ?? "Preview failed"), { hint: j.hint }); }
      const url = URL.createObjectURL(await res.blob());
      if (audioRef.current) { audioRef.current.src = url; void audioRef.current.play(); }
    } catch (e) { setError({ message: (e as Error).message, hint: (e as { hint?: string }).hint }); }
    finally { setPreviewing(false); }
  }

  async function onSubmit(f: FormValues) {
    setBusy(true);
    setError(null);
    try {
      if (targetSec < 5) throw new Error("Choose a duration of at least 5 seconds.");
      const { project } = await api<{ project: { id: string } }>("/api/projects", {
        method: "POST",
        json: {
          title: f.title, topic: f.topic, brief: f.brief || undefined, storyText: f.storyText || undefined, language: f.language,
          targetDurationSec: targetSec, aspectRatio: f.aspectRatio, resolution: f.resolution, fps: Number(f.fps), style: f.style,
          videoModel: f.videoModel || undefined, deities: f.deities,
          settings: {
            narration: { mode: f.narrationMode, voice: f.voice, pace: Number(f.pace) },
            keepModelAudio: f.keepModelAudio, draftMode: f.draftMode,
            subtitles: { enabled: f.subtitles, burnIn: f.burnIn, fontSize: Number(f.fontSize) },
            music: { volume: Number(f.musicVolume) }, pronunciation: {}, ...(f.seed ? { seed: Number(f.seed) } : {}),
          },
        },
      });
      const refIds: string[] = [];
      for (const file of refs) refIds.push((await upload(file, "reference_image", project.id)).asset.id);
      if (music) {
        const { asset } = await upload(music, "music", project.id);
        await api(`/api/projects/${project.id}`, { method: "PATCH", json: { settings: { narration: { mode: f.narrationMode, voice: f.voice, pace: Number(f.pace) }, keepModelAudio: f.keepModelAudio, draftMode: f.draftMode, subtitles: { enabled: f.subtitles, burnIn: f.burnIn, fontSize: Number(f.fontSize) }, music: { assetId: asset.id, volume: Number(f.musicVolume) }, pronunciation: {} } } });
      }
      let planned = false;
      if (models.data?.configured) {
        try { await api(`/api/projects/${project.id}/plan`, { method: "POST", json: { storyText: f.storyText || undefined } }); planned = true; } catch { /* editor explains */ }
      }
      if (refIds.length && planned) {
        const { project: full } = await api<{ project: { characters: { id: string }[]; scenes: { id: string }[] } }>(`/api/projects/${project.id}`);
        if (full.characters.length) for (const c of full.characters) await api(`/api/characters/${c.id}`, { method: "PATCH", json: { referenceAssetIds: refIds.slice(0, 8) } });
        else for (const s of full.scenes) await api(`/api/scenes/${s.id}`, { method: "PATCH", json: { referenceAssetIds: refIds.slice(0, 8) } });
      }
      router.push(`/projects/${project.id}`);
    } catch (e) {
      setError({ message: (e as Error).message, hint: (e as { hint?: string }).hint });
      setBusy(false);
    }
  }

  const blocking = analysis?.issues.length || analysis?.planError;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[1fr_340px]" noValidate>
      <div className="space-y-6">
        <header>
          <h1 className="font-[family-name:var(--font-display)] text-3xl">Create a video</h1>
          <p className="text-muted">Describe the story. You will review the scene plan before anything is generated or billed.</p>
        </header>

        <Card className="space-y-4">
          <h2 className="font-medium">Story</h2>
          <Field label="Project title" error={errors.title?.message}><Input {...register("title", { required: "Give the project a title" })} placeholder="Krishna and the butter pots" /></Field>
          <Field label="Topic" hint="One or two sentences about the story." error={errors.topic?.message}><Input {...register("topic", { required: "Describe the topic", minLength: { value: 3, message: "Too short" } })} placeholder="Little Krishna steals butter from the village of Gokul" /></Field>
          <Field label="Creative brief (optional)"><Textarea {...register("brief")} placeholder="Mood, key moments, what to avoid…" /></Field>
          <Field label="Narration script (optional)" hint="Write or paste the narration. It is split across scenes and stays fully editable. Leave empty to write it per scene in the editor. Invented dialogue is not presented as scripture.">
            <Textarea {...register("storyText")} className="min-h-40" />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Deities & characters</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(CHARACTER_PRESETS).map(([id, c]) => (
                <Controller key={id} control={control} name="deities" render={({ field }) => (
                  <label className={`cursor-pointer rounded-full border px-3 py-1.5 text-sm ${field.value.includes(id) ? "border-accent bg-accent/15 text-accent" : "border-border hover:bg-surface2"}`}>
                    <input type="checkbox" className="sr-only" checked={field.value.includes(id)} onChange={(e) => field.onChange(e.target.checked ? [...field.value, id] : field.value.filter((x) => x !== id))} />
                    {c.name}
                  </label>
                )} />
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">These add editable appearance notes to your Character Bible. They are artistic starting points, not canonical claims.</p>
          </fieldset>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-medium">Format</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Language"><Select {...register("language")}>{LANGS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}</Select></Field>
            <Field label="Animation style"><Select {...register("style")}>{Object.keys(STYLE_PRESETS).map((s) => <option key={s} value={s}>{s}</option>)}</Select></Field>
            <Field label="Target duration" hint="The target for the finished video. It is assembled from several short clips.">
              <Select {...register("durationChoice")}>{DURATION_PRESETS.map((d) => <option key={d} value={d}>{fmt(d)}</option>)}<option value="custom">Custom…</option></Select>
            </Field>
            {v.durationChoice === "custom" && <Field label="Custom seconds (5–600)"><Input type="number" min={5} max={600} {...register("customDuration", { valueAsNumber: true })} /></Field>}
            <Field label="Aspect ratio"><Select {...register("aspectRatio")}><option value="16:9">16:9 landscape (YouTube)</option><option value="9:16">9:16 vertical (Shorts / Reels)</option><option value="1:1">1:1 square</option></Select></Field>
            <Field label="Generation resolution"><Select {...register("resolution")}><option value="480p">480p (draft, cheapest)</option><option value="720p">720p</option><option value="1080p">1080p</option></Select></Field>
          </div>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-medium">Video model</h2>
          {models.data && !models.data.configured && <Notice tone="demo">OPENROUTER_API_KEY is not set, so models and capabilities cannot be loaded. You can still create the project and write scenes; generation stays disabled. <a className="underline" href="/setup">Setup</a></Notice>}
          <Field label="Model" hint="Capabilities come live from the provider; unsupported combinations are blocked.">
            <Select {...register("videoModel")} disabled={!models.data?.models.length}>
              <option value="">{models.data?.defaultModel ?? "Default"} (default)</option>
              {models.data?.models.filter((m) => m.id !== models.data?.defaultModel).map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
            </Select>
          </Field>
          {caps && !models.data?.models.some((m) => m.id === models.data?.defaultModel) && !v.videoModel && <Notice tone="warn">The default model {models.data?.defaultModel} is not currently listed by the provider. Choose another model.</Notice>}
          {models.data?.configured && !caps && <Notice tone="warn">Model “{modelId}” is not listed by the provider. Choose another.</Notice>}
        </Card>

        <Card className="space-y-4">
          <h2 className="font-medium">Narration, subtitles & music</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Narration"><Select {...register("narrationMode")}>
              <option value="sarvam">Sarvam AI narration</option><option value="model">Seedance-generated audio</option><option value="none">No narration</option><option value="upload">My own narration (upload in editor)</option>
            </Select></Field>
            {v.narrationMode === "sarvam" && <>
              <Field label="Voice"><Select {...register("voice")}>{(voices.data?.voices ?? [{ id: "shubh", label: "Shubh" }]).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select></Field>
              <Field label={`Speaking pace: ${Number(v.pace).toFixed(2)}×`}><input type="range" min={0.5} max={2} step={0.05} className="w-full accent-[var(--accent)]" {...register("pace")} /></Field>
              <div className="flex items-end"><Button type="button" variant="outline" onClick={preview} disabled={previewing || voices.data?.configured === false}>{previewing ? "Loading…" : "Preview voice"}</Button></div>
              <audio ref={audioRef} className="sm:col-span-2" controls hidden={false} />
            </>}
            {v.narrationMode === "sarvam" && <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" {...register("keepModelAudio")} /> Also keep Seedance ambient audio, ducked under the narration (it is never claimed to sync with narration)</label>}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register("subtitles")} /> Subtitles from the approved script</label>
            {v.subtitles && <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register("burnIn")} /> Burn into video (SRT is always downloadable)</label>}
            <Field label="Background music (optional)" hint="WAV or MP3 you have the rights to use."><Input type="file" accept="audio/wav,audio/mpeg" onChange={(e) => setMusic(e.target.files?.[0] ?? null)} /></Field>
            <Field label={`Music volume: ${Math.round(Number(v.musicVolume) * 100)}%`}><input type="range" min={0} max={1} step={0.05} className="w-full accent-[var(--accent)]" {...register("musicVolume")} /></Field>
          </div>
          <p className="text-xs text-muted">Music ducks automatically under narration.</p>
        </Card>

        <Card className="space-y-4">
          <h2 className="font-medium">Reference images</h2>
          <Field label="Character / style references" hint="PNG, JPEG or WebP, up to 8. Only upload images you have permission to use. Used when the selected model supports reference inputs; consistency across scenes is not guaranteed.">
            <Input type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={(e) => setRefs(Array.from(e.target.files ?? []).slice(0, 8))} />
          </Field>
          {refs.length > 0 && <div className="flex flex-wrap gap-2">{refs.map((f) => <span key={f.name} className="rounded bg-surface2 px-2 py-1 text-xs">{f.name}</span>)}</div>}
        </Card>

        <details className="rounded-xl border border-border bg-surface p-5">
          <summary className="cursor-pointer font-medium">Advanced generation settings</summary>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Frame rate (final video)"><Select {...register("fps", { valueAsNumber: true })}><option value={24}>24 fps</option><option value={25}>25 fps</option><option value={30}>30 fps</option></Select></Field>
            <Field label="Seed (optional)" hint="Not guaranteed to be deterministic by every provider."><Input type="number" {...register("seed")} /></Field>
            <Field label="Subtitle size"><Input type="number" min={12} max={96} {...register("fontSize", { valueAsNumber: true })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...register("draftMode")} /> Draft workflow (prefer low resolution; finalize later)</label>
          </div>
        </details>
      </div>

      <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
        <Card className="space-y-3">
          <h2 className="font-medium">Plan summary</h2>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Target length</dt><dd>{targetSec ? fmt(targetSec) : "–"}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Model</dt><dd className="truncate pl-4">{modelId || "–"}</dd></div>
            {analysis?.plan && <>
              <div className="flex justify-between"><dt className="text-muted">Estimated clips</dt><dd>{analysis.plan.clipDurations.length}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Planned length</dt><dd>{fmt(analysis.plan.totalSec)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Clip lengths</dt><dd>{[...new Set(analysis.plan.clipDurations)].join("/")}s</dd></div>
            </>}
            <div className="flex justify-between"><dt className="text-muted">Cost</dt><dd>Shown before you confirm</dd></div>
          </dl>
          {!caps && <p className="text-xs text-muted">Connect OpenRouter to see model-specific clip counts.</p>}
          {analysis?.issues.map((i) => <Notice key={i.message} tone="error">{i.message}{i.validOptions && <> Options: {i.validOptions.join(", ")}.</>}</Notice>)}
          {analysis?.planError && <Notice tone="error">{analysis.planError}</Notice>}
          {analysis?.plan?.warnings.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
          {v.narrationMode === "model" && caps?.supportsAudio === false && <Notice tone="error">This model cannot generate audio.</Notice>}
        </Card>
        {error && <Notice tone="error">{error.message}{error.hint && <span className="block opacity-80">{error.hint}</span>}</Notice>}
        <Button type="submit" className="w-full" disabled={busy || Boolean(blocking)}><Play className="size-4" aria-hidden /> {busy ? "Creating…" : "Create project & plan scenes"}</Button>
        <p className="text-xs text-muted">Nothing is generated or charged yet. You will review the scene plan and a cost estimate first.</p>
      </aside>
    </form>
  );
}
