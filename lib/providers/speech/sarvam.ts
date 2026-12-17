import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { env } from "@/lib/env";
import { ProviderError } from "@/lib/errors";
import { concatAudio, probe } from "@/lib/render/ffmpeg";
import { chunkText } from "./chunking";
import { applyPronunciation } from "./pronunciation";
import type { SpeechProvider, SynthesizeRequest, SynthesizedAudio, Voice } from "./types";

const ALL_LANGS = ["hi-IN", "en-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"];

/** bulbul:v3 speakers as listed in Sarvam's current API reference. Maintained server-side (no list endpoint is documented). */
const V3_SPEAKERS = [
  "shubh", "aditya", "ritu", "priya", "neha", "rahul", "pooja", "rohan", "simran", "kavya", "amit", "dev", "ishita",
  "shreya", "ratan", "varun", "manan", "sumit", "roopa", "kabir", "aayan", "ashutosh", "advait", "anand", "tanya",
  "tarun", "sunny", "mani", "gokul", "vijay", "shruti", "suhani", "mohit", "kavitha", "rehan", "soham", "rupali",
];

const MAX_CHARS: Record<string, number> = { "bulbul:v3": 2500, "bulbul:v4-flash": 2500, "bulbul:v2": 1500 };

export class SarvamSpeechProvider implements SpeechProvider {
  readonly id = "sarvam";
  constructor(private fetchImpl: typeof fetch = fetch) {}

  isConfigured() {
    return Boolean(env().SARVAM_API_KEY);
  }

  async getVoices(): Promise<Voice[]> {
    return V3_SPEAKERS.map((s) => ({ id: s, label: s[0].toUpperCase() + s.slice(1), model: "bulbul:v3", languages: ALL_LANGS }));
  }

  estimateCost(characters: number) {
    const p = env().SARVAM_PRICE_PER_10K_CHARS;
    return p ? (characters / 10_000) * p : null;
  }

  private async synthChunk(text: string, req: SynthesizeRequest, model: string) {
    const key = env().SARVAM_API_KEY;
    if (!key) throw new ProviderError("sarvam", "SARVAM_API_KEY is not configured on the server.", 503, false, undefined, "Add it to .env and restart.");
    const body: Record<string, unknown> = {
      text,
      language_code: req.languageCode,
      speaker: req.voice,
      model,
      output_audio_codec: "wav",
      speech_sample_rate: 24000,
    };
    if (req.pace !== undefined) body.pace = req.pace;
    let res: Response;
    try {
      res = await this.fetchImpl(`${env().SARVAM_BASE_URL}/text-to-speech`, {
        method: "POST",
        headers: { "api-subscription-key": key, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      throw new ProviderError("sarvam", `Could not reach Sarvam (${(e as Error).name}).`, undefined, true);
    }
    if (!res.ok) {
      let msg = "";
      try {
        const j = (await res.json()) as { error?: { message?: string } };
        msg = j.error?.message ?? "";
      } catch {
        /* ignore */
      }
      const hint = res.status === 403 ? "Check SARVAM_API_KEY." : res.status === 429 ? "Sarvam quota or rate limit reached." : res.status === 422 ? "Check that the speaker matches the model and the language." : undefined;
      throw new ProviderError("sarvam", `Sarvam error ${res.status}${msg ? `: ${msg}` : ""}`, res.status, res.status === 429 || res.status >= 500, undefined, hint);
    }
    const j = (await res.json()) as { request_id?: string; audios?: string[] };
    if (!j.audios?.length) throw new ProviderError("sarvam", "Sarvam returned no audio.", 502);
    return { audio: Buffer.from(j.audios[0], "base64"), requestId: j.request_id ?? "" };
  }

  async synthesizeSpeech(req: SynthesizeRequest): Promise<SynthesizedAudio> {
    const model = req.model ?? env().SARVAM_MODEL;
    const prepared = applyPronunciation(req.text, req.pronunciationOverrides);
    const chunks = chunkText(prepared, (MAX_CHARS[model] ?? 1500) - 100);
    if (chunks.length === 0) throw new ProviderError("sarvam", "Narration text is empty.", 400);

    const dir = await mkdtemp(path.join(tmpdir(), "bhakti-tts-"));
    try {
      const files: string[] = [];
      const requestIds: string[] = [];
      for (let i = 0; i < chunks.length; i++) {
        const { audio, requestId } = await this.synthChunk(chunks[i], req, model); // sequential: order preserved
        const f = path.join(dir, `c${i}.wav`);
        await writeFile(f, audio);
        files.push(f);
        requestIds.push(requestId);
      }
      const out = path.join(dir, "out.wav");
      await concatAudio(files, out);
      const info = await probe(out);
      return {
        wav: new Uint8Array(await readFile(out)),
        durationSec: info.durationSec,
        chunks: chunks.length,
        characters: chunks.reduce((n, c) => n + c.length, 0),
        requestIds,
      };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}
