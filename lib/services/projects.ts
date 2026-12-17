import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { deleteAssets } from "@/lib/assets";
import { planDurations } from "@/lib/planning/duration-planner";
import { planFromStory } from "@/lib/planning/story";
import { CHARACTER_PRESETS } from "@/lib/planning/templates";
import { projectSettingsSchema } from "@/lib/settings";
import { videoProvider } from "@/lib/providers/registry";
import type { Prisma } from "@/lib/generated/prisma/client";

export const createProjectSchema = z.object({
  title: z.string().trim().min(1).max(120),
  topic: z.string().trim().min(3).max(500),
  brief: z.string().max(4000).optional(),
  language: z.string().regex(/^[a-z]{2}-IN$/).default("hi-IN"),
  targetDurationSec: z.number().int().min(5),
  aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  resolution: z.enum(["480p", "720p", "1080p"]).default("720p"),
  fps: z.number().int().min(12).max(60).default(24),
  style: z.string().max(60).default("2d-devotional"),
  videoModel: z.string().max(120).optional(),
  storyText: z.string().max(50_000).optional(),
  deities: z.array(z.string()).max(6).default([]),
  settings: projectSettingsSchema.optional(),
});

export const updateProjectSchema = createProjectSchema.partial().extend({ planApproved: z.boolean().optional() });

export function assertWithinQuota(targetDurationSec: number) {
  if (targetDurationSec > env().MAX_PROJECT_DURATION_SEC) {
    throw new AppError(`Maximum project length is ${env().MAX_PROJECT_DURATION_SEC}s.`, 400, "quota");
  }
}

export async function createProject(userId: string, input: z.infer<typeof createProjectSchema>) {
  assertWithinQuota(input.targetDurationSec);
  const { deities, settings, ...rest } = input;
  return db().project.create({
    data: {
      ...rest,
      userId,
      settings: (settings ?? projectSettingsSchema.parse({})) as Prisma.InputJsonValue,
      characters: {
        create: deities.filter((d) => CHARACTER_PRESETS[d]).map((d) => {
          const { name, appearance, skinTone, clothing, hairstyle, attributes, palette } = CHARACTER_PRESETS[d];
          return { name, appearance, skinTone, clothing, hairstyle, attributes, palette };
        }),
      },
    },
  });
}

/** Build (or rebuild) the scene plan for review. Requires live model metadata so impossible durations are caught. */
export async function buildPlan(userId: string, projectId: string, opts: { storyText?: string }) {
  const project = await db().project.findFirstOrThrow({ where: { id: projectId, userId }, include: { characters: true } });
  const model = project.videoModel ?? env().DEFAULT_VIDEO_MODEL;
  let durations: number[] = [];
  let unverified = false;
  if (videoProvider().isConfigured()) {
    try {
      durations = (await videoProvider().getCapabilities()).find((m) => m.id === model)?.supportedDurations ?? [];
    } catch (e) {
      throw new AppError(`Could not load model capabilities: ${(e as Error).message}`, 503, "capabilities_unavailable", "Check OPENROUTER_API_KEY and connectivity on /setup.");
    }
    if (!durations.length) throw new AppError(`The provider does not list durations for ${model}; choose another model.`, 400, "model_unsupported");
  } else {
    // Setup mode: allow manual planning with placeholder clip lengths. Generation re-validates against the provider's real capabilities.
    durations = [5, 10];
    unverified = true;
  }
  const plan = planDurations({ targetSec: project.targetDurationSec, supportedDurations: durations, maxScenes: env().MAX_SCENES_PER_PROJECT, maxStretch: env().MAX_CLIP_STRETCH });
  if (unverified) plan.warnings.push("Setup mode: clip lengths are placeholders (5s/10s) because the provider is not connected. They are checked against the real model before any generation starts.");
  const story = opts.storyText ?? project.storyText ?? "";
  const items = planFromStory(story, {
    topic: project.topic,
    brief: project.brief ?? undefined,
    language: project.language,
    style: project.style,
    clipDurations: plan.clipDurations,
    characters: project.characters,
  });
  await db().$transaction([
    db().scene.deleteMany({ where: { projectId } }),
    db().scene.createMany({
      data: items.map((s, i) => ({
        projectId,
        position: i,
        title: s.title,
        durationSec: s.durationSeconds,
        narrationText: s.narrationText,
        visualPrompt: s.visualPrompt,
        cameraMovement: s.cameraMovement,
        transition: s.transition,
        characterIds: project.characters.map((c) => c.id),
      })),
    }),
    db().project.update({ where: { id: projectId }, data: { storyText: story, planApproved: false, status: "draft" } }),
  ]);
  return plan;
}

export async function deleteProject(userId: string, projectId: string) {
  const assets = await db().asset.findMany({ where: { projectId, userId }, select: { id: true } });
  await deleteAssets(assets.map((a) => a.id));
  await db().project.deleteMany({ where: { id: projectId, userId } });
}

export async function duplicateProject(userId: string, projectId: string) {
  const p = await db().project.findFirstOrThrow({ where: { id: projectId, userId }, include: { characters: true, scenes: true } });
  return db().project.create({
    data: {
      userId,
      title: `${p.title} (copy)`,
      topic: p.topic,
      brief: p.brief,
      language: p.language,
      targetDurationSec: p.targetDurationSec,
      aspectRatio: p.aspectRatio,
      resolution: p.resolution,
      fps: p.fps,
      style: p.style,
      videoModel: p.videoModel,
      settings: p.settings as Prisma.InputJsonValue,
      storyText: p.storyText,
      characters: { create: p.characters.map(({ id: _i, projectId: _p, referenceAssetIds, ...c }) => ({ ...c, referenceAssetIds })) },
      // Clips are not copied: the duplicate would otherwise share storage objects with the original.
      scenes: { create: p.scenes.map((s) => ({ position: s.position, title: s.title, durationSec: s.durationSec, narrationText: s.narrationText, visualPrompt: s.visualPrompt, negativePrompt: s.negativePrompt, cameraMovement: s.cameraMovement, transition: s.transition, characterIds: [], referenceAssetIds: s.referenceAssetIds })) },
    },
  });
}
