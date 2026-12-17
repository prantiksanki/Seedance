"use client";
import { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { api, useApi } from "@/lib/client";
import { Button, Card, Field, Input, Notice, Select, Spinner } from "./ui";

interface SettingsResp {
  profile: { email: string; name: string | null };
  defaults: { language: string; aspectRatio: string; resolution: string; voice: string; videoModel?: string };
  integrations: Record<string, boolean>;
  limits: { maxProjectDurationSec: number; maxScenes: number; sceneConcurrency: number; maxUploadMb: number; storage: string };
  usage: { provider: string; kind: string; count: number; units: number; costUsd: number | null }[];
}

export function SettingsPanel() {
  const { data, loading, reload } = useApi<SettingsResp>("/api/settings");
  if (loading || !data) return <Spinner />;
  return <SettingsForm data={data} reload={reload} />;
}

function SettingsForm({ data, reload }: { data: SettingsResp; reload: () => Promise<void> }) {
  const [d, setD] = useState(data.defaults);
  const [name, setName] = useState(data.profile.name ?? "");
  const [msg, setMsg] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  async function save() {
    try { await api("/api/settings", { method: "PUT", json: { defaults: d, name } }); setMsg({ tone: "info", text: "Saved." }); await reload(); } catch (e) { setMsg({ tone: "error", text: (e as Error).message }); }
  }
  const upd = (k: keyof SettingsResp["defaults"]) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setD({ ...d, [k]: e.target.value });

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="font-[family-name:var(--font-display)] text-3xl">Settings</h1>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <Card className="space-y-4">
        <h2 className="font-medium">Profile</h2>
        <Field label="Email"><Input value={data.profile.email} disabled /></Field>
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-medium">Generation defaults</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Language"><Select value={d.language} onChange={upd("language")}>{[["hi-IN", "Hindi"], ["en-IN", "English"], ["bn-IN", "Bengali"], ["gu-IN", "Gujarati"], ["kn-IN", "Kannada"], ["ml-IN", "Malayalam"], ["mr-IN", "Marathi"], ["od-IN", "Odia"], ["pa-IN", "Punjabi"], ["ta-IN", "Tamil"], ["te-IN", "Telugu"]].map(([c, n]) => <option key={c} value={c}>{n}</option>)}</Select></Field>
          <Field label="Voice (Sarvam speaker id)"><Input value={d.voice} onChange={upd("voice")} /></Field>
          <Field label="Aspect ratio"><Select value={d.aspectRatio} onChange={upd("aspectRatio")}><option>16:9</option><option>9:16</option><option>1:1</option></Select></Field>
          <Field label="Resolution"><Select value={d.resolution} onChange={upd("resolution")}><option>480p</option><option>720p</option><option>1080p</option></Select></Field>
        </div>
        <Button onClick={save}>Save settings</Button>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-medium">Provider connections</h2>
        <p className="text-sm text-muted">API keys are configured on the server (environment variables) and are never shown or sent to the browser. This page only reports whether each key is present.</p>
        {[["openrouter", "OpenRouter (Seedance video)"], ["sarvam", "Sarvam (narration)"], ["redis", "Redis queue"], ["storage", "Storage"]].map(([k, label]) => (
          <div key={k} className="flex items-center gap-2 text-sm">{data.integrations[k] ? <CheckCircle2 className="size-4 text-ok" aria-label="Configured" /> : <XCircle className="size-4 text-danger" aria-label="Missing" />}{label}: {data.integrations[k] ? "configured" : "not configured"}</div>
        ))}
        <a className="text-sm text-accent underline" href="/setup">Run live diagnostics</a>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-medium">Limits & jobs</h2>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-muted">Max project length</dt><dd>{data.limits.maxProjectDurationSec}s</dd>
          <dt className="text-muted">Max scenes</dt><dd>{data.limits.maxScenes}</dd>
          <dt className="text-muted">Parallel scene generations</dt><dd>{data.limits.sceneConcurrency}</dd>
          <dt className="text-muted">Max upload</dt><dd>{data.limits.maxUploadMb} MB</dd>
          <dt className="text-muted">Storage driver</dt><dd>{data.limits.storage}</dd>
        </dl>
        <p className="text-xs text-muted">Limits are set by the server operator (see the README configuration table).</p>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-medium">Usage</h2>
        {data.usage.length === 0 ? <p className="text-sm text-muted">No usage recorded yet.</p> : (
          <table className="w-full text-sm"><thead className="text-left text-muted"><tr><th>Provider</th><th>Kind</th><th>Requests</th><th>Units</th><th>Cost (as reported)</th></tr></thead><tbody>
            {data.usage.map((u) => <tr key={u.provider + u.kind} className="border-t border-border"><td className="py-1.5">{u.provider}</td><td>{u.kind}</td><td>{u.count}</td><td>{u.units}{u.kind === "video" ? " s" : u.kind === "tts" ? " chars" : ""}</td><td>{u.costUsd != null ? `$${u.costUsd.toFixed(2)}` : "not reported"}</td></tr>)}
          </tbody></table>
        )}
      </Card>
    </div>
  );
}
