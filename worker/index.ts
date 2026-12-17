import "dotenv/config";
import { readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Worker } from "bullmq";
import { db } from "../lib/db";
import { env } from "../lib/env";
import { logger } from "../lib/logger";
import { generateNarration, generateScene, isCancelled, runGenerate, runRender, setJobState } from "../lib/jobs/orchestrator";
import { QUEUE_NAME, enqueue, redis, type PipelineJob } from "../lib/jobs/queues";

async function runSceneJob(jobId: string, sceneId: string) {
  const job = await db().generationJob.findUniqueOrThrow({ where: { id: jobId } });
  if (job.state === "queued") await setJobState(jobId, "generating_scenes", { stage: "Scene clip", totalUnits: 1, doneUnits: 0, error: null, errorHint: null });
  await generateNarration(job.userId, sceneId);
  const r = await generateScene(jobId, sceneId);
  if (r === "completed") {
    await db().generationJob.update({ where: { id: jobId }, data: { doneUnits: 1 } });
    await setJobState(jobId, "completed", { stage: "Scene ready" });
  } else if (r === "failed") {
    const g = await db().sceneGeneration.findFirst({ where: { sceneId }, orderBy: { attempt: "desc" } });
    await setJobState(jobId, "failed", { error: g?.error ?? "Scene generation failed.", errorHint: "Edit the prompt or retry this scene." });
  }
}

const worker = new Worker<PipelineJob>(
  QUEUE_NAME,
  async (job) => {
    const d = job.data;
    logger.info({ type: d.type, jobId: d.jobId }, "job started");
    if (d.type === "generate") await runGenerate(d.jobId);
    else if (d.type === "scene") await runSceneJob(d.jobId, d.sceneId);
    else await runRender(d.jobId, d.renderId);
  },
  { connection: redis(), concurrency: 4, lockDuration: 120_000 },
);
worker.on("failed", (job, err) => logger.error({ id: job?.id, err: err.message }, "job failed"));
worker.on("completed", (job) => logger.info({ id: job.id }, "job completed"));

/** On boot, re-enqueue jobs left in an active state (worker died mid-run). Idempotent: providerJobIds are resumed, not resubmitted. */
async function recover() {
  const active = await db().generationJob.findMany({
    where: { state: { in: ["generating_audio", "generating_scenes", "rendering"] } },
  });
  for (const j of active) {
    if (await isCancelled(j.id)) continue;
    if (j.type === "generate") {
      await db().generationJob.update({ where: { id: j.id }, data: { state: "queued" } });
      // BullMQ may still hold the job (stalled-job recovery); a duplicate id is rejected harmlessly.
      await enqueue({ type: "generate", jobId: j.id }).catch(() => undefined);
    } else {
      await db().generationJob.update({
        where: { id: j.id },
        data: { state: "failed", error: "Interrupted by a worker restart.", errorHint: "Press retry; finished clips are kept." },
      });
    }
    logger.warn({ jobId: j.id, type: j.type }, "recovered interrupted job");
  }
}

async function sweepTemp() {
  const dir = tmpdir();
  for (const name of await readdir(dir)) {
    if (!name.startsWith("bhakti-")) continue;
    const full = path.join(dir, name);
    const s = await stat(full).catch(() => null);
    if (s && Date.now() - s.mtimeMs > 6 * 3600_000) await rm(full, { recursive: true, force: true });
  }
}

async function main() {
  env();
  await recover();
  await sweepTemp().catch(() => undefined);
  setInterval(() => void sweepTemp().catch(() => undefined), 3600_000).unref();
  logger.info({ concurrency: env().SCENE_CONCURRENCY }, "worker ready");
}

const shutdown = async () => {
  logger.info("shutting down");
  await worker.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
void main();
