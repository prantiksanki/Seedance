import { z } from "zod";

export const ASPECTS = ["16:9", "9:16", "1:1"] as const;
export const DURATION_PRESETS = [15, 30, 60, 90, 120, 180, 300, 600] as const;

export const projectSettingsSchema = z.object({
  narration: z
    .object({
      mode: z.enum(["sarvam", "model", "none", "upload"]).default("sarvam"),
      voice: z.string().default("shubh"),
      pace: z.number().min(0.5).max(2).default(1),
      model: z.string().optional(),
      uploadedAssetId: z.string().optional(),
    })
    .default({ mode: "sarvam", voice: "shubh", pace: 1 }),
  /** Model-generated audio is only requested when narration mode is "model", or "sarvam" with keepModelAudio. */
  keepModelAudio: z.boolean().default(false),
  subtitles: z
    .object({ enabled: z.boolean().default(true), fontSize: z.number().min(12).max(96).default(40), burnIn: z.boolean().default(true) })
    .default({ enabled: true, fontSize: 40, burnIn: true }),
  music: z
    .object({ assetId: z.string().optional(), volume: z.number().min(0).max(1).default(0.25) })
    .default({ volume: 0.25 }),
  draftMode: z.boolean().default(false),
  seed: z.number().int().optional(),
  pronunciation: z.record(z.string(), z.string()).default({}),
});
export type ProjectSettings = z.infer<typeof projectSettingsSchema>;

export const parseSettings = (raw: unknown): ProjectSettings => projectSettingsSchema.parse(raw ?? {});

/** Explicit audio policy: which sources feed the final mix. */
export function audioPolicy(s: ProjectSettings) {
  const narrationOn = s.narration.mode === "sarvam" || s.narration.mode === "upload";
  const modelAudioRequested = s.narration.mode === "model" || (narrationOn && s.keepModelAudio);
  return {
    requestModelAudio: modelAudioRequested,
    // With external narration, model audio (if kept) is ducked heavily so speech never overlaps.
    modelAudioVolume: narrationOn ? 0.15 : 1,
    narrationOn,
  };
}
