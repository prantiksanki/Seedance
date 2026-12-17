import { z } from "zod";
import { authed, parseBody } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { speechProvider } from "@/lib/providers/registry";

const schema = z.object({
  text: z.string().min(1).max(300),
  languageCode: z.string().regex(/^[a-z]{2}-IN$/),
  voice: z.string().min(1).max(60),
  pace: z.number().min(0.5).max(2).optional(),
});

/** Short voice preview. Returns audio/wav directly; nothing is stored. */
export const POST = authed(async (req) => {
  const b = await parseBody(req, schema);
  const p = speechProvider();
  if (!p.isConfigured()) throw new AppError("SARVAM_API_KEY is not configured.", 503, "setup", "Add it to .env and restart.");
  const res = await p.synthesizeSpeech(b);
  return new Response(Buffer.from(res.wav), { headers: { "Content-Type": "audio/wav", "Cache-Control": "no-store" } });
}, { limit: 15 });
