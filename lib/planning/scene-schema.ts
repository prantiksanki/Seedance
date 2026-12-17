import { z } from "zod";

export const TRANSITIONS = ["cut", "dissolve", "fade", "wipe"] as const;

export const sceneSchema = z.object({
  sceneNumber: z.number().int().min(1),
  title: z.string().min(1).max(120),
  durationSeconds: z.number().int().min(1).max(60),
  narrationText: z.string().max(4000).default(""),
  visualPrompt: z.string().min(10).max(4000),
  negativePrompt: z.string().max(1000).optional(),
  cameraMovement: z.string().max(200).optional(),
  characterIds: z.array(z.string()).default([]),
  referenceAssetIds: z.array(z.string()).default([]),
  transition: z.enum(TRANSITIONS).default("dissolve"),
});
export type ScenePlanItem = z.infer<typeof sceneSchema>;

export const storyPlanSchema = z.object({
  title: z.string().min(1).max(160),
  story: z.string().min(1),
  characters: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        appearance: z.string().min(1),
        clothing: z.string().optional(),
        attributes: z.string().optional(),
      }),
    )
    .default([]),
  scenes: z.array(sceneSchema).min(1),
});
export type StoryPlan = z.infer<typeof storyPlanSchema>;

/** Parse untrusted model output (possibly wrapped in markdown fences). Returns a result, never throws. */
export function parseStoryPlan(raw: string) {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let json: unknown;
  try {
    json = JSON.parse(cleaned);
  } catch {
    return { ok: false as const, error: "Model output was not valid JSON." };
  }
  const r = storyPlanSchema.safeParse(json);
  if (!r.success) return { ok: false as const, error: r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  return { ok: true as const, plan: r.data };
}
