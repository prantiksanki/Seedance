import type { GenerateVideoRequest, VideoModelCapabilities } from "./types";

export interface CapabilityIssue {
  field: "model" | "durationSec" | "resolution" | "aspectRatio" | "generateAudio" | "firstFrameUrl" | "referenceImageUrls";
  message: string;
  validOptions?: (string | number)[];
}

/** Returns an empty array when the request is valid for the model. Never silently accepts impossible combos. */
export function validateRequest(
  req: Partial<GenerateVideoRequest>,
  caps: VideoModelCapabilities | undefined,
): CapabilityIssue[] {
  const issues: CapabilityIssue[] = [];
  if (!caps) return [{ field: "model", message: `Model "${req.model}" is not available from the provider.` }];
  if (req.durationSec !== undefined && caps.supportedDurations.length && !caps.supportedDurations.includes(req.durationSec)) {
    issues.push({
      field: "durationSec",
      message: `${caps.id} supports clip durations of ${caps.supportedDurations.join(", ")}s, not ${req.durationSec}s.`,
      validOptions: caps.supportedDurations,
    });
  }
  if (req.resolution && caps.supportedResolutions.length && !caps.supportedResolutions.includes(req.resolution)) {
    issues.push({
      field: "resolution",
      message: `${caps.id} does not support ${req.resolution}.`,
      validOptions: caps.supportedResolutions,
    });
  }
  if (req.aspectRatio && caps.supportedAspectRatios.length && !caps.supportedAspectRatios.includes(req.aspectRatio)) {
    issues.push({
      field: "aspectRatio",
      message: `${caps.id} does not support aspect ratio ${req.aspectRatio}.`,
      validOptions: caps.supportedAspectRatios,
    });
  }
  if (req.generateAudio && caps.supportsAudio === false) {
    issues.push({ field: "generateAudio", message: `${caps.id} cannot generate audio.` });
  }
  if ((req.firstFrameUrl || req.lastFrameUrl) && caps.supportsFrameImages === false) {
    issues.push({ field: "firstFrameUrl", message: `${caps.id} does not accept first/last frame images.` });
  }
  if (req.referenceImageUrls?.length && caps.supportsReferences === false) {
    issues.push({ field: "referenceImageUrls", message: `${caps.id} does not accept reference images.` });
  }
  return issues;
}
