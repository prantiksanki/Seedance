import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { ProviderError, redact } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { saveAsset } from "@/lib/assets";
import { buildScenePrompt } from "@/lib/planning/prompt-builder";
import { speechProvider, videoProvider } from "@/lib/providers/registry";
import { validateRequest } from "@/lib/providers/video/capabilities";
import { renderTimeline } from "@/lib/render/render";
import { audioPolicy, parseSettings } from "@/lib/settings";
import { storage } from "@/lib/storage";
import { assertTransition, type JobStateName } from "./state-machine";
import type { AssetKind } from "@/lib/generated/prisma/client";

const log = logger.child({ mod: "orchestrator" });

export const timing = {
  pollMs: Number(process.env.VIDEO_POLL_MS ?? 15_000),
  maxPollMs: 30_000,
  timeoutMs: 30 * 60_000,
  sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
};

export async function setJobState(jobId: string, to: JobStateName, patch: { stage?: string; error?: string | null; errorHint?: string | null; totalUnits?: number; doneUnits?: number } = {}) {
  const job = await db().generationJob.findUniqueOrThrow({ where: { id: jobId } });
  assertTransition(job.state as JobStateName, to);
  await db().generationJob.update({ where: { id: jobId }, data: { state: to, ...patch } });
  await db().project.update({ where: { id: job.projectId }, data: { status: to } });
}

export async function isCancelled(jobId: string) {
  const j = await db().generationJob.findUnique({ where: { id: jobId }, select: { state: true } });
  return !j || j.state === "cancelled";
}

function failMessage(e: unknown): { message: string; hint?: string } {
  if (e instanceof ProviderError) return { message: redact(e.message), hint: e.hint };
  return { message: redact(e instanceof Error ? e.message : "Unknown error") };
}

// ---------- narration ----------

export async function generateNarration(userId: string, sceneId: string) {
  const scene = await db().scene.findUniqueOrThrow({ where: { id: sceneId }, include: { project: true } });
  const settings = parseSettings(scene.project.settings);
  if (settings.narration.mode !== "sarvam" || !scene.narrationText.trim() || scene.narrationAssetId) return;
  const tts = speechProvider();
  const res = await tts.synthesizeSpeech({
    text: scene.narrationText,
    languageCode: scene.project.language,
    voice: settings.narration.voice,
    pace: settings.narration.pace,
    model: settings.narration.model,
    pronunciationOverrides: settings.pronunciation,
  });
  const asset = await saveAsset({ userId, projectId: scene.projectId, kind: "narration", name: `Scene ${scene.position + 1} narration`, mimeType: "audio/wav", data: res.wav, durationSec: res.durationSec });
  await db().scene.update({ where: { id: sceneId }, data: { narrationAssetId: asset.id, narrationDurationSec: res.durationSec } });
  await db().usageRecord.create({
    data: { userId, projectId: scene.projectId, provider: "sarvam", kind: "tts", units: res.characters, cost: tts.estimateCost(res.characters) },
  });
}

// ---------- scene video ----------

async function referenceDataUrls(assetIds: string[], userId: string): Promise<string[]> {
  const assets = await db().asset.findMany({ where: { id: { in: assetIds }, userId, mimeType: { startsWith: "image/" } } });
  const out: string[] = [];
  for (const a of assets) out.push(`data:${a.mimeType};base64,${(await storage().get(a.storageKey)).toString("base64")}`);
  return out;
}

/**
 * Idempotent scene generation. A persisted providerJobId is ALWAYS resumed rather than resubmitted,
 * so worker restarts and queue retries can never create a second paid generation for the same attempt.
 */
export async function generateScene(jobId: string, sceneId: string): Promise<"completed" | "failed" | "cancelled"> {
  const job = await db().generationJob.findUniqueOrThrow({ where: { id: jobId } });
  const scene = await db().scene.findUniqueOrThrow({ where: { id: sceneId }, include: { project: { include: { characters: true } } } });
  if (scene.project.userId !== job.userId) throw new Error("Ownership mismatch");
  const project = scene.project;
  const settings = parseSettings(project.settings);
  const policy = audioPolicy(settings);
  const video = videoProvider();

  let gen = await db().sceneGeneration.findFirst({ where: { sceneId }, orderBy: { attempt: "desc" } });
  if (gen?.status === "completed" && gen.outputAssetId && scene.clipAssetId === gen.outputAssetId) return "completed";

  if (!gen || gen.status === "completed" || gen.status === "failed") {
    const model = project.videoModel ?? env().DEFAULT_VIDEO_MODEL;
    const caps = (await video.getCapabilities()).find((m) => m.id === model);
    const refIds = [...scene.referenceAssetIds, ...project.characters.filter((c) => scene.characterIds.includes(c.id)).flatMap((c) => c.referenceAssetIds)];
    const refUrls = refIds.length ? await referenceDataUrls(refIds, job.userId) : [];
    const req = {
      model,
      prompt: buildScenePrompt({ visualPrompt: scene.visualPrompt, cameraMovement: scene.cameraMovement, characters: project.characters.filter((c) => scene.characterIds.includes(c.id)), style: project.style, negativePrompt: scene.negativePrompt }),
      durationSec: scene.durationSec,
      resolution: project.resolution,
      aspectRatio: project.aspectRatio,
      generateAudio: policy.requestModelAudio,
      seed: settings.seed,
      referenceImageUrls: refUrls.length ? refUrls : undefined,
    };
    const issues = validateRequest(req, caps);
    if (issues.length) {
      const msg = issues.map((i) => i.message).join(" ");
      await db().sceneGeneration.create({ data: { sceneId, attempt: (gen?.attempt ?? 0) + 1, model, durationSec: scene.durationSec, status: "failed", error: msg } });
      await db().scene.update({ where: { id: sceneId }, data: { status: "failed" } });
      return "failed";
    }
    const attempt = (gen?.attempt ?? 0) + 1;
    gen = await db().sceneGeneration.create({ data: { sceneId, attempt, model, resolution: project.resolution, durationSec: scene.durationSec, status: "queued" } });
    await db().scene.update({ where: { id: sceneId }, data: { status: "generating" } });
    try {
      const { jobId: providerJobId } = await video.generateVideo(req);
      gen = await db().sceneGeneration.update({ where: { id: gen.id }, data: { providerJobId, status: "generating" } });
    } catch (e) {
      const m = failMessage(e);
      await db().sceneGeneration.update({ where: { id: gen.id }, data: { status: "failed", error: m.message } });
      // Retryable transport errors before any id was issued are safe to retry by BullMQ (no job existed provider-side
      // unless the response was lost; we surface that risk in the docs).
      if (e instanceof ProviderError && e.retryable && e.providerStatus === 429) throw e;
      await db().scene.update({ where: { id: sceneId }, data: { status: "failed" } });
      return "failed";
    }
  }

  if (!gen.providerJobId) return "failed";
  // Poll with backoff.
  const started = Date.now();
  let wait = timing.pollMs;
  while (Date.now() - started < timing.timeoutMs) {
    if (await isCancelled(jobId)) return "cancelled";
    let st;
    try {
      st = await video.getJobStatus(gen.providerJobId);
    } catch (e) {
      if (e instanceof ProviderError && e.retryable) {
        await timing.sleep(e.retryAfterMs ?? wait);
        wait = Math.min(wait * 1.5, timing.maxPollMs);
        continue;
      }
      throw e;
    }
    if (st.status === "failed") {
      await db().sceneGeneration.update({ where: { id: gen.id }, data: { status: "failed", error: redact(st.error ?? "Provider reported failure.") } });
      await db().scene.update({ where: { id: sceneId }, data: { status: "failed" } });
      return "failed";
    }
    if (st.status === "completed") {
      const out = await video.retrieveOutput(gen.providerJobId, 0);
      const asset = await saveAsset({ userId: job.userId, projectId: project.id, kind: "scene_clip", name: `Scene ${scene.position + 1} clip`, mimeType: out.mimeType.startsWith("video/") ? out.mimeType : "video/mp4", data: out.data });
      await db().sceneGeneration.update({ where: { id: gen.id }, data: { status: "completed", outputAssetId: asset.id, cost: st.costUsd } });
      await db().scene.update({ where: { id: sceneId }, data: { status: "completed", clipAssetId: asset.id } });
      await db().usageRecord.create({ data: { userId: job.userId, projectId: project.id, provider: "openrouter", kind: "video", units: scene.durationSec, cost: st.costUsd ?? null, providerJobId: gen.providerJobId } });
      return "completed";
    }
    await timing.sleep(wait);
    wait = Math.min(wait * 1.2, timing.maxPollMs);
  }
  await db().sceneGeneration.update({ where: { id: gen.id }, data: { error: "Timed out waiting for provider. The provider job may still finish; retry to resume polling." } });
  await db().scene.update({ where: { id: sceneId }, data: { status: "failed" } });
  return "failed";
}

// ---------- whole-project generation ----------

async function pool<T>(items: T[], limit: number, fn: (x: T) => Promise<void>) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift()!);
  }));
}

export async function runGenerate(jobId: string) {
  const job = await db().generationJob.findUniqueOrThrow({ where: { id: jobId } });
  const scenes = await db().scene.findMany({ where: { projectId: job.projectId }, orderBy: { position: "asc" } });
  const todo = scenes.filter((s) => s.status !== "completed");
  try {
    if (job.state === "queued") await setJobState(jobId, "generating_audio", { stage: "Narration", totalUnits: scenes.length, doneUnits: 0, error: null, errorHint: null });
    for (const s of scenes) {
      if (await isCancelled(jobId)) return;
      await generateNarration(job.userId, s.id);
    }
    await setJobState(jobId, "generating_scenes", { stage: "Scene clips", totalUnits: scenes.length, doneUnits: scenes.length - todo.length });
    let failed = 0;
    await pool(todo, env().SCENE_CONCURRENCY, async (s) => {
      if (await isCancelled(jobId)) return;
      const r = await generateScene(jobId, s.id);
      if (r === "failed") failed++;
      if (r === "completed") await db().generationJob.update({ where: { id: jobId }, data: { doneUnits: { increment: 1 } } });
    });
    if (await isCancelled(jobId)) return;
    if (failed) {
      await setJobState(jobId, "failed", { error: `${failed} scene(s) failed.`, errorHint: "Open the project, review the failed scenes, and retry them. Completed scenes are kept and won't be charged again." });
    } else {
      await setJobState(jobId, "completed", { stage: "All clips ready" });
      // Clips are ready but the project is only "completed" once a render exists.
      await db().project.update({ where: { id: job.projectId }, data: { status: "processing_video" } });
    }
  } catch (e) {
    const m = failMessage(e);
    log.error({ jobId, err: m.message }, "generate failed");
    const cur = await db().generationJob.findUnique({ where: { id: jobId } });
    if (cur && cur.state !== "failed" && cur.state !== "cancelled") await setJobState(jobId, "failed", { error: m.message, errorHint: m.hint ?? "Retry the job; completed scenes are skipped." });
    if (e instanceof ProviderError && e.retryable) throw e;
  }
}

// ---------- render ----------

async function toTemp(dir: string, assetKey: string, name: string) {
  const f = path.join(dir, name);
  await writeFile(f, await storage().get(assetKey));
  return f;
}

export async function runRender(jobId: string, renderId: string) {
  const job = await db().generationJob.findUniqueOrThrow({ where: { id: jobId } });
  const project = await db().project.findUniqueOrThrow({ where: { id: job.projectId }, include: { scenes: { orderBy: { position: "asc" } } } });
  const settings = parseSettings(project.settings);
  const policy = audioPolicy(settings);
  const dir = await mkdtemp(path.join(tmpdir(), "bhakti-render-"));
  try {
    await setJobState(jobId, "rendering", { stage: "Rendering", error: null, errorHint: null, totalUnits: 0, doneUnits: 0 });
    await db().render.update({ where: { id: renderId }, data: { status: "rendering" } });
    const missing = project.scenes.filter((s) => !s.clipAssetId);
    if (missing.length) throw new Error(`Scenes ${missing.map((s) => s.position + 1).join(", ")} have no generated clip yet.`);

    const assetIds = project.scenes.flatMap((s) => [s.clipAssetId!, s.narrationAssetId].filter(Boolean) as string[]);
    if (settings.music.assetId) assetIds.push(settings.music.assetId);
    if (settings.narration.mode === "upload" && settings.narration.uploadedAssetId) assetIds.push(settings.narration.uploadedAssetId);
    const assets = new Map((await db().asset.findMany({ where: { id: { in: assetIds }, userId: job.userId } })).map((a) => [a.id, a]));
    const scenes = [];
    for (const s of project.scenes) {
      const clip = assets.get(s.clipAssetId!);
      if (!clip) throw new Error(`Clip for scene ${s.position + 1} is missing from storage.`);
      const narr = s.narrationAssetId && policy.narrationOn ? assets.get(s.narrationAssetId) : undefined;
      scenes.push({
        clipPath: await toTemp(dir, clip.storageKey, `clip-${s.id}.mp4`),
        targetSec: s.durationSec,
        transition: s.transition,
        narrationPath: narr ? await toTemp(dir, narr.storageKey, `narr-${s.id}.wav`) : undefined,
        narrationText: s.narrationText,
      });
    }
    const music = settings.music.assetId ? assets.get(settings.music.assetId) : undefined;
    const uploaded = settings.narration.mode === "upload" && settings.narration.uploadedAssetId ? assets.get(settings.narration.uploadedAssetId) : undefined;
    const out = await renderTimeline({
      scenes,
      aspect: project.aspectRatio,
      height: parseInt(project.resolution, 10) || 720,
      fps: project.fps,
      workDir: path.join(dir, "work"),
      subtitles: settings.subtitles,
      musicPath: music ? await toTemp(dir, music.storageKey, "music.bin") : undefined,
      globalNarrationPath: uploaded ? await toTemp(dir, uploaded.storageKey, "narration-upload.bin") : undefined,
      musicVolume: settings.music.volume,
      modelAudioVolume: policy.requestModelAudio ? policy.modelAudioVolume : 0,
    });
    const video = await saveAsset({ userId: job.userId, projectId: project.id, kind: "export" as AssetKind, name: `${project.title}.mp4`, mimeType: "video/mp4", data: await readFile(out.videoPath), durationSec: out.durationSec });
    const thumb = await saveAsset({ userId: job.userId, projectId: project.id, kind: "thumbnail", name: `${project.title} thumbnail`, mimeType: "image/jpeg", data: await readFile(out.thumbnailPath) });
    const srt = out.srtPath ? await saveAsset({ userId: job.userId, projectId: project.id, kind: "subtitle", name: `${project.title}.srt`, mimeType: "text/plain", data: await readFile(out.srtPath) }) : null;
    await db().render.update({ where: { id: renderId }, data: { status: "completed", videoAssetId: video.id, thumbnailAssetId: thumb.id, srtAssetId: srt?.id, durationSec: out.durationSec, settings: { notes: out.notes, width: out.width, height: out.height } } });
    await db().project.update({ where: { id: project.id }, data: { actualDurationSec: out.durationSec } });
    await setJobState(jobId, "completed", { stage: "Render complete" });
  } catch (e) {
    const m = failMessage(e);
    log.error({ jobId, renderId, err: m.message }, "render failed");
    await db().render.update({ where: { id: renderId }, data: { status: "failed", error: m.message } });
    await setJobState(jobId, "failed", { error: m.message, errorHint: "Fix the issue above and press Render again; no clips are regenerated." }).catch(() => undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
