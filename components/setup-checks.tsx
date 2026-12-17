"use client";
import { CheckCircle2, XCircle } from "lucide-react";
import { useApi } from "@/lib/client";
import { Button, Card, Notice, Spinner } from "./ui";

interface Setup {
  ready: boolean;
  generationReady: boolean;
  checks: Record<string, { ok: boolean; message: string }>;
}

const LABEL: Record<string, string> = { database: "PostgreSQL", redis: "Redis (job queue)", ffmpeg: "FFmpeg", storage: "Storage", openrouter: "OpenRouter (Seedance video)", sarvam: "Sarvam (narration)" };

export function SetupChecks() {
  const { data, loading, reload } = useApi<Setup>("/api/setup");
  if (loading) return <Spinner />;
  if (!data) return <Notice tone="error">Could not run diagnostics. Is the server running?</Notice>;
  return (
    <div className="space-y-4">
      <Notice tone={data.generationReady ? "info" : "demo"}>
        {data.generationReady ? "All required services are reachable. Real generation is enabled." : "Setup mode: real video generation is disabled until the items below are green."}
      </Notice>
      <Card className="divide-y divide-border p-0">
        {Object.entries(data.checks).map(([k, c]) => (
          <div key={k} className="flex items-start gap-3 px-5 py-3">
            {c.ok ? <CheckCircle2 className="mt-0.5 size-5 text-ok" aria-label="OK" /> : <XCircle className="mt-0.5 size-5 text-danger" aria-label="Problem" />}
            <div>
              <div className="font-medium">{LABEL[k] ?? k}</div>
              <div className="text-sm text-muted">{c.message}</div>
            </div>
          </div>
        ))}
      </Card>
      <Button variant="outline" onClick={() => void reload()}>Re-run checks</Button>
    </div>
  );
}
