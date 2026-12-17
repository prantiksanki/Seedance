export interface VideoModelCapabilities {
  id: string;
  name?: string;
  supportedDurations: number[];
  supportedResolutions: string[];
  supportedAspectRatios: string[];
  pricingSkus: Record<string, string> | null;
  supportsFrameImages: boolean | null; // null = provider metadata does not say
  supportsReferences: boolean | null;
  supportsAudio: boolean | null;
}

export interface GenerateVideoRequest {
  model: string;
  prompt: string;
  durationSec: number;
  resolution?: string;
  aspectRatio?: string;
  generateAudio?: boolean;
  seed?: number;
  firstFrameUrl?: string;
  lastFrameUrl?: string;
  referenceImageUrls?: string[];
}

export type VideoJobStatus = "pending" | "in_progress" | "completed" | "failed";

export interface VideoJob {
  id: string;
  status: VideoJobStatus;
  error?: string;
  costUsd?: number;
  outputUrls?: string[];
}

export interface VideoProvider {
  readonly id: string;
  isConfigured(): boolean;
  getCapabilities(): Promise<VideoModelCapabilities[]>;
  generateVideo(req: GenerateVideoRequest): Promise<{ jobId: string }>;
  getJobStatus(jobId: string): Promise<VideoJob>;
  /** Returns null when the provider has no documented cancel endpoint. */
  cancelJob(jobId: string): Promise<boolean>;
  retrieveOutput(jobId: string, index?: number): Promise<{ data: Uint8Array; mimeType: string }>;
  /** Returns null when no reliable pricing data exists. */
  estimateCost(req: Pick<GenerateVideoRequest, "model" | "durationSec" | "resolution">, caps?: VideoModelCapabilities[]): Promise<number | null>;
}
