import { db } from "@/lib/db";
import { env, integrationStatus } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { enqueue } from "@/lib/jobs/queues";
import { isActive, type JobStateName } from "@/lib/jobs/state-machine";
import { parseSettings } from "@/lib/settings";
import { speechProvider, videoProvider } from "@/lib/providers/registry";
import { validateRequest } from "@/lib/providers/video/capabilities";

async function assertCanStart(userId: string, projectId: string) {
  const jobs = await db().generationJob.findMany({ where: { userId }, select: { state: true, projectId: true } });
  const active = jobs.filter((j) => isActive(j.state as JobStateName));
  if (active.some((j) => j.projectId === projectId)) throw new AppError("This project already has a job running.", 409, "job_active", "Wait for it to finish or cancel it.");
  if (active.length >= env().MAX_CONCURRENT_JOBS_PER_USER) throw new AppError(`You can run at most ${env().MAX_CONCURRENT_JOBS_PER_USER} jobs at once.`, 429, "quota");
}

function assertIntegrations(needVideo: boolean, needTts: boolean) {
  const s = integrationStatus();
  if (!s.redis) throw new AppError("Background worker queue (Redis) is not configured.", 503, "setup", "Set REDIS_URL and run the worker. See /setup.");
  if (needVideo && !s.openrouter) throw new AppError("OPENROUTER_API_KEY is not configured, so real video generation is unavailable.", 503, "setup", "Add the key to .env on the server and restart. See /setup.");
  if (needTts && !s.sarvam) throw new AppError("SARVAM_API_KEY is not configured, so Sarvam narration is unavailable.", 503, "setup", "Add the key to .env, or switch narration to 'none' or 'upload'.");
}

export interface Estimate {
  sceneCount: number;
  videoSeconds: number;
  videoCostUsd: number | null;
  ttsCharacters: number;
  ttsCost: number | null;
  scenesAlreadyDone: number;
  notes: string[];
}

export async function estimate(userId: string, projectId: string): Promise<Estimate> {
  const project = await db().project.findFirstOrThrow({ where: { id: projectId, userId }, include: { scenes: true } });
  const model = project.videoModel ?? env().DEFAULT_VIDEO_MODEL;
  const todo = project.scenes.filter((s) => s.status !== "completed");
  let costs: (number | null)[] = todo.map(() => null);
  const notes: string[] = [];
  try {
    const caps = await videoProvider().getCapabilities();
    costs = await Promise.all(todo.map((s) => videoProvider().estimateCost({ model, durationSec: s.durationSec, resolution: project.resolution }, caps)));
  } catch {
    notes.push("Pricing unavailable: the provider could not be reached.");
  }
  const known = costs.every((c) => c !== null) && todo.length > 0;
  if (!known && todo.length) notes.push("Video cost is unknown: the provider did not return per-second pricing for this model/resolution.");
  const settings = parseSettings(project.settings);
  const ttsChars = settings.narration.mode === "sarvam" ? project.scenes.filter((s) => !s.narrationAssetId).reduce((n, s) => n + s.narrationText.length, 0) : 0;
  return {
    sceneCount: project.scenes.length,
    videoSeconds: todo.reduce((n, s) => n + s.durationSec, 0),
    videoCostUsd: known ? costs.reduce<number>((n, c) => n + (c ?? 0), 0) : null,
    ttsCharacters: ttsChars,
    ttsCost: ttsChars ? speechProvider().estimateCost(ttsChars) : null,
    scenesAlreadyDone: project.scenes.length - todo.length,
    notes,
  };
}

export async function startGenerate(userId: string, projectId: string) {
  const project = await db().project.findFirstOrThrow({ where: { id: projectId, userId }, include: { scenes: true } });
  if (!project.scenes.length) throw new AppError("Create the scene plan first.", 400, "no_plan");
  if (!project.planApproved) throw new AppError("Review and approve the scene plan before generating.", 400, "plan_unapproved");
  const settings = parseSettings(project.settings);
  const todo = project.scenes.filter((s) => s.status !== "completed");
  if (!todo.length) throw new AppError("All scenes are already generated. Render the video or regenerate a scene.", 400, "nothing_to_do");
  await assertCanStart(userId, projectId);
  assertIntegrations(true, settings.narration.mode === "sarvam");

  // Reject impossible combinations up-front instead of failing mid-run.
  const model = project.videoModel ?? env().DEFAULT_VIDEO_MODEL;
  const caps = (await videoProvider().getCapabilities()).find((m) => m.id === model);
  const issues = [...new Set(todo.flatMap((s) => validateRequest({ model, durationSec: s.durationSec, resolution: project.resolution, aspectRatio: project.aspectRatio }, caps).map((i) => i.message)))];
  if (issues.length) throw new AppError(issues.join(" "), 400, "unsupported_combination", "Change the model, resolution, aspect ratio or scene durations.");

  await db().scene.updateMany({ where: { projectId, status: "failed" }, data: { status: "pending" } });
  const job = await db().generationJob.create({ data: { userId, projectId, type: "generate", state: "queued", totalUnits: project.scenes.length, doneUnits: project.scenes.length - todo.length } });
  await db().project.update({ where: { id: projectId }, data: { status: "queued" } });
  await enqueue({ type: "generate", jobId: job.id });
  return job;
}

export async function startSceneRegeneration(userId: string, sceneId: string) {
  const scene = await db().scene.findFirstOrThrow({ where: { id: sceneId, project: { userId } }, include: { project: true } });
  await assertCanStart(userId, scene.projectId);
  assertIntegrations(true, parseSettings(scene.project.settings).narration.mode === "sarvam");
  // Supersede the previous generation so a fresh paid attempt is created (only this scene is touched).
  await db().sceneGeneration.updateMany({ where: { sceneId, status: { in: ["generating", "queued"] } }, data: { status: "failed", error: "Superseded by regeneration." } });
  await db().scene.update({ where: { id: sceneId }, data: { status: "pending", clipAssetId: null } });
  const job = await db().generationJob.create({ data: { userId, projectId: scene.projectId, type: "scene", state: "queued", totalUnits: 1 } });
  await enqueue({ type: "scene", jobId: job.id, sceneId });
  return job;
}

export async function startRender(userId: string, projectId: string) {
  const project = await db().project.findFirstOrThrow({ where: { id: projectId, userId }, include: { scenes: true } });
  const missing = project.scenes.filter((s) => s.status !== "completed" || !s.clipAssetId);
  if (!project.scenes.length || missing.length) throw new AppError(`Scene(s) ${missing.map((s) => s.position + 1).join(", ") || "-"} have no finished clip. Generate them first.`, 400, "clips_missing");
  await assertCanStart(userId, projectId);
  assertIntegrations(false, false);
  const job = await db().generationJob.create({ data: { userId, projectId, type: "render", state: "queued" } });
  const render = await db().render.create({ data: { projectId, status: "queued", settings: { aspect: project.aspectRatio, resolution: project.resolution, fps: project.fps } } });
  await enqueue({ type: "render", jobId: job.id, renderId: render.id });
  return { job, render };
}

export async function cancelJob(userId: string, jobId: string) {
  const job = await db().generationJob.findFirstOrThrow({ where: { id: jobId, userId } });
  if (!isActive(job.state as JobStateName)) throw new AppError("Job is not running.", 409);
  // Provider-side cancellation is not supported by OpenRouter's video API; in-flight provider jobs may still be billed.
  await db().generationJob.update({ where: { id: jobId }, data: { state: "cancelled", stage: "Cancelled", error: null } });
  await db().project.update({ where: { id: job.projectId }, data: { status: "cancelled" } });
  return { note: "Stopped. Clips already submitted to the provider cannot be cancelled and may still be billed." };
}

export async function retryJob(userId: string, jobId: string) {
  const job = await db().generationJob.findFirstOrThrow({ where: { id: jobId, userId } });
  if (job.state !== "failed" && job.state !== "cancelled") throw new AppError("Only failed or cancelled jobs can be retried.", 409);
  if (job.type === "generate") return startGenerate(userId, job.projectId);
  if (job.type === "render") return (await startRender(userId, job.projectId)).job;
  throw new AppError("Retry a scene from the project editor.", 400);
}
