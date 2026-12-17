import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env, integrationStatus } from "@/lib/env";
import { redis } from "@/lib/jobs/queues";
import { ffmpeg } from "@/lib/render/ffmpeg";
import { videoProvider } from "@/lib/providers/registry";

/**
 * Public setup diagnostics: booleans and generic messages only. Never echoes env values.
 * The provider check performs one cheap read-only request (model list) so a bad key is detected honestly.
 */
export async function GET() {
  const s = integrationStatus();
  const checks: Record<string, { ok: boolean; message: string }> = {};
  const run = async (name: string, fn: () => Promise<string>) => {
    try {
      checks[name] = { ok: true, message: await fn() };
    } catch (e) {
      checks[name] = { ok: false, message: (e as Error).message.slice(0, 200) };
    }
  };
  await run("database", async () => {
    await db().$queryRaw`SELECT 1`;
    return "Connected";
  });
  await run("redis", async () => ((await redis().ping()) === "PONG" ? "Connected" : "No response"));
  await run("ffmpeg", async () => {
    await ffmpeg(["-version"]);
    return "FFmpeg available";
  });
  checks.storage = { ok: s.storage, message: env().STORAGE_DRIVER === "local" ? "Local disk storage (development)" : s.storage ? "S3-compatible storage configured" : "S3 variables missing" };
  if (!s.openrouter) checks.openrouter = { ok: false, message: "OPENROUTER_API_KEY not set. Video generation disabled." };
  else await run("openrouter", async () => `Key accepted; ${(await videoProvider().getCapabilities()).length} video models listed`);
  checks.sarvam = s.sarvam ? { ok: true, message: "SARVAM_API_KEY is set (validated on first narration or voice preview)" } : { ok: false, message: "SARVAM_API_KEY not set. Sarvam narration disabled." };
  const ready = checks.database?.ok && checks.redis?.ok && checks.ffmpeg?.ok;
  return NextResponse.json({ ready, generationReady: Boolean(ready && checks.openrouter?.ok), demoMode: !checks.openrouter?.ok, checks });
}
