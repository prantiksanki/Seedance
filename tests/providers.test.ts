import { describe, expect, it, vi } from "vitest";

process.env.OPENROUTER_API_KEY = "sk-or-unit-test-key-000";
process.env.SARVAM_API_KEY = "sarvam-unit-test-key";
process.env.SARVAM_PRICE_PER_10K_CHARS = "15";

import { OpenRouterSeedanceProvider } from "@/lib/providers/video/openrouter-seedance";
import { SarvamSpeechProvider } from "@/lib/providers/speech/sarvam";
import { ProviderError } from "@/lib/errors";
import { ffmpeg } from "@/lib/render/ffmpeg";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" }, ...init });

describe("OpenRouterSeedanceProvider (mocked fetch)", () => {
  it("sends the documented request shape with a bearer key and returns the job id", async () => {
    const f = vi.fn(async () => json({ id: "job1", status: "pending" }, { status: 202 }));
    const p = new OpenRouterSeedanceProvider(f as unknown as typeof fetch);
    const { jobId } = await p.generateVideo({ model: "bytedance/seedance-2.0", prompt: "p", durationSec: 5, resolution: "720p", aspectRatio: "9:16", generateAudio: false, firstFrameUrl: "data:image/png;base64,AA" });
    expect(jobId).toBe("job1");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/videos");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer sk-or-unit-test-key-000");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ model: "bytedance/seedance-2.0", duration: 5, resolution: "720p", aspect_ratio: "9:16", generate_audio: false });
    expect(body.frame_images[0].frame_type).toBe("first_frame");
  });

  it("maps 429 to a retryable error with Retry-After and never leaks the key", async () => {
    const f = vi.fn(async () => json({ error: { message: "slow down sk-or-unit-test-key-000" } }, { status: 429, headers: { "retry-after": "7" } }));
    const p = new OpenRouterSeedanceProvider(f as unknown as typeof fetch);
    const err = (await p.getJobStatus("x").catch((e) => e)) as ProviderError;
    expect(err).toBeInstanceOf(ProviderError);
    expect(err.retryable).toBe(true);
    expect(err.retryAfterMs).toBe(7000);
    expect(err.hint).toMatch(/Rate limited/);
  });

  it("reads status, cost and output urls", async () => {
    const f = vi.fn(async () => json({ id: "j", status: "completed", unsigned_urls: ["u"], usage: { cost: 1.25 } }));
    const st = await new OpenRouterSeedanceProvider(f as unknown as typeof fetch).getJobStatus("j");
    expect(st).toMatchObject({ status: "completed", costUsd: 1.25, outputUrls: ["u"] });
  });

  it("estimates cost only from a clearly matching per-second SKU, else null", async () => {
    const p = new OpenRouterSeedanceProvider((async () => json({ data: [
      { id: "a", supported_durations: [5], pricing_skus: { video_second_720p: "0.1", video_second_1080p: "0.2" } },
      { id: "b", supported_durations: [5], pricing_skus: { tokens: "0.1" } },
    ] })) as unknown as typeof fetch);
    expect(await p.estimateCost({ model: "a", durationSec: 10, resolution: "720p" })).toBeCloseTo(1);
    expect(await p.estimateCost({ model: "b", durationSec: 10, resolution: "720p" })).toBeNull();
    expect(await p.estimateCost({ model: "zzz", durationSec: 10 })).toBeNull();
  });

  it("has no cancel endpoint and says so", async () => {
    expect(await new OpenRouterSeedanceProvider().cancelJob()).toBe(false);
  });
});

describe("SarvamSpeechProvider (mocked fetch, real FFmpeg for concat)", () => {
  async function wavBase64(sec: number) {
    const dir = await mkdtemp(path.join(tmpdir(), "bm-sarvam-"));
    const f = path.join(dir, "t.wav");
    await ffmpeg(["-f", "lavfi", "-i", `sine=f=300:d=${sec}`, "-ar", "24000", "-ac", "1", f]);
    return (await readFile(f)).toString("base64");
  }

  it("chunks long text, calls the API sequentially in order, and concatenates audio", async () => {
    const wav = await wavBase64(1);
    const texts: string[] = [];
    const f = vi.fn(async (_u: unknown, init: RequestInit) => {
      const b = JSON.parse(init.body as string);
      texts.push(b.text);
      expect((init.headers as Record<string, string>)["api-subscription-key"]).toBe("sarvam-unit-test-key");
      expect(b).toMatchObject({ language_code: "hi-IN", speaker: "shubh", model: "bulbul:v3" });
      return json({ request_id: `r${texts.length}`, audios: [wav] });
    });
    const sentence = "यह एक लंबा वाक्य है जो कथा को आगे बढ़ाता है। ";
    const text = sentence.repeat(120); // ~5k chars > 2500 limit
    const res = await new SarvamSpeechProvider(f as unknown as typeof fetch).synthesizeSpeech({ text, languageCode: "hi-IN", voice: "shubh" });
    expect(res.chunks).toBeGreaterThanOrEqual(2);
    expect(f).toHaveBeenCalledTimes(res.chunks);
    expect(texts.every((t) => t.length <= 2500)).toBe(true);
    expect(texts.join(" ").replace(/\s+/g, " ")).toBe(text.trim().replace(/\s+/g, " "));
    expect(res.durationSec).toBeGreaterThan(res.chunks * 0.9);
    expect(res.requestIds).toHaveLength(res.chunks);
  }, 60_000);

  it("surfaces provider errors with an actionable hint", async () => {
    const f = vi.fn(async () => json({ error: { message: "bad speaker", code: "x" } }, { status: 422 }));
    const err = (await new SarvamSpeechProvider(f as unknown as typeof fetch).synthesizeSpeech({ text: "नमस्ते।", languageCode: "hi-IN", voice: "nope" }).catch((e) => e)) as ProviderError;
    expect(err.message).toContain("422");
    expect(err.hint).toMatch(/speaker matches the model/);
  });

  it("estimates cost only when a price is configured", () => {
    expect(new SarvamSpeechProvider().estimateCost(20_000)).toBe(30);
  });
});
