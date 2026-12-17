import { env } from "@/lib/env";
import { ProviderError } from "@/lib/errors";
import type { GenerateVideoRequest, VideoJob, VideoModelCapabilities, VideoProvider } from "./types";

const REQUEST_TIMEOUT_MS = 30_000;
const MODELS_TTL_MS = 10 * 60_000;

type Fetch = typeof fetch;

interface RawModel {
  id: string;
  name?: string;
  supported_durations?: number[];
  supported_resolutions?: string[];
  supported_aspect_ratios?: string[];
  pricing_skus?: Record<string, string> | null;
  allowed_passthrough_parameters?: string[];
}

export class OpenRouterSeedanceProvider implements VideoProvider {
  readonly id = "openrouter";
  private cache: { at: number; models: VideoModelCapabilities[] } | null = null;

  constructor(private fetchImpl: Fetch = fetch) {}

  isConfigured() {
    return Boolean(env().OPENROUTER_API_KEY);
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    const key = env().OPENROUTER_API_KEY;
    if (!key) throw new ProviderError("openrouter", "OPENROUTER_API_KEY is not configured on the server.", 503, false, undefined, "Add it to .env and restart.");
    let res: Response;
    try {
      res = await this.fetchImpl(`${env().OPENROUTER_BASE_URL}${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      throw new ProviderError("openrouter", `Could not reach OpenRouter (${(e as Error).name}).`, undefined, true);
    }
    if (!res.ok) throw await this.toError(res);
    return res;
  }

  private async toError(res: Response): Promise<ProviderError> {
    let detail = "";
    try {
      const body = (await res.json()) as { error?: { message?: string } | string; message?: string };
      detail = typeof body.error === "string" ? body.error : (body.error?.message ?? body.message ?? "");
    } catch {
      /* non-JSON body */
    }
    const retryAfter = Number(res.headers.get("retry-after"));
    const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined;
    const hint =
      res.status === 401 || res.status === 403
        ? "Check OPENROUTER_API_KEY."
        : res.status === 402
          ? "OpenRouter credits are insufficient. Top up your account."
          : res.status === 429
            ? "Rate limited. Lower SCENE_CONCURRENCY or wait."
            : undefined;
    return new ProviderError("openrouter", `OpenRouter error ${res.status}${detail ? `: ${detail}` : ""}`, res.status, res.status === 429 || res.status >= 500, retryAfterMs, hint);
  }

  async getCapabilities(): Promise<VideoModelCapabilities[]> {
    if (this.cache && Date.now() - this.cache.at < MODELS_TTL_MS) return this.cache.models;
    const res = await this.call("/videos/models", { method: "GET" });
    const body = (await res.json()) as { data?: RawModel[] };
    const models = (body.data ?? []).map<VideoModelCapabilities>((m) => ({
      id: m.id,
      name: m.name,
      supportedDurations: m.supported_durations ?? [],
      supportedResolutions: m.supported_resolutions ?? [],
      supportedAspectRatios: m.supported_aspect_ratios ?? [],
      pricingSkus: m.pricing_skus ?? null,
      supportsFrameImages: null,
      supportsReferences: null,
      supportsAudio: null,
    }));
    this.cache = { at: Date.now(), models };
    return models;
  }

  /** Single submission; callers must NOT blindly retry once an id may have been issued. */
  async generateVideo(req: GenerateVideoRequest): Promise<{ jobId: string }> {
    const body: Record<string, unknown> = { model: req.model, prompt: req.prompt, duration: req.durationSec };
    if (req.resolution) body.resolution = req.resolution;
    if (req.aspectRatio) body.aspect_ratio = req.aspectRatio;
    if (req.generateAudio !== undefined) body.generate_audio = req.generateAudio;
    if (req.seed !== undefined) body.seed = req.seed;
    const frames: unknown[] = [];
    if (req.firstFrameUrl) frames.push({ type: "image_url", image_url: { url: req.firstFrameUrl }, frame_type: "first_frame" });
    if (req.lastFrameUrl) frames.push({ type: "image_url", image_url: { url: req.lastFrameUrl }, frame_type: "last_frame" });
    if (frames.length) body.frame_images = frames;
    else if (req.referenceImageUrls?.length)
      body.input_references = req.referenceImageUrls.map((url) => ({ type: "image_url", image_url: { url } }));

    const res = await this.call("/videos", { method: "POST", body: JSON.stringify(body) });
    const json = (await res.json()) as { id?: string };
    if (!json.id) throw new ProviderError("openrouter", "OpenRouter accepted the request but returned no job id.", 502);
    return { jobId: json.id };
  }

  async getJobStatus(jobId: string): Promise<VideoJob> {
    const res = await this.call(`/videos/${encodeURIComponent(jobId)}`);
    const j = (await res.json()) as {
      id: string;
      status: VideoJob["status"];
      error?: string | { message?: string };
      unsigned_urls?: string[];
      usage?: { cost?: number };
    };
    return {
      id: j.id ?? jobId,
      status: j.status,
      error: typeof j.error === "string" ? j.error : j.error?.message,
      costUsd: typeof j.usage?.cost === "number" ? j.usage.cost : undefined,
      outputUrls: j.unsigned_urls,
    };
  }

  async cancelJob(): Promise<boolean> {
    return false; // No cancel endpoint in the documented OpenRouter video API.
  }

  async retrieveOutput(jobId: string, index = 0) {
    const res = await this.call(`/videos/${encodeURIComponent(jobId)}/content?index=${index}`, {
      headers: { Accept: "video/*" },
    });
    return { data: new Uint8Array(await res.arrayBuffer()), mimeType: res.headers.get("content-type") ?? "video/mp4" };
  }

  async estimateCost(req: { model: string; durationSec: number; resolution?: string }, caps?: VideoModelCapabilities[]) {
    const list = caps ?? (await this.getCapabilities());
    const skus = list.find((m) => m.id === req.model)?.pricingSkus;
    if (!skus) return null;
    // Only use a per-second SKU that clearly matches; otherwise report unknown.
    const entries = Object.entries(skus).filter(([k, v]) => /second/i.test(k) && Number.isFinite(Number(v)));
    const match = entries.find(([k]) => req.resolution && k.toLowerCase().includes(req.resolution.toLowerCase())) ?? (entries.length === 1 ? entries[0] : undefined);
    if (!match) return null;
    return Number(match[1]) * req.durationSec;
  }
}
