import { authed } from "@/lib/api";
import { env } from "@/lib/env";
import { speechProvider } from "@/lib/providers/registry";

export const GET = authed(async () => {
  const p = speechProvider();
  return { configured: p.isConfigured(), model: env().SARVAM_MODEL, voices: await p.getVoices(), source: "server-maintained list (Sarvam documents no voices endpoint)" };
});
