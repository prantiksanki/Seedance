import { Queue } from "bullmq";
import IORedis from "ioredis";
import { AppError } from "@/lib/errors";

export type PipelineJob =
  | { type: "generate"; jobId: string }
  | { type: "scene"; jobId: string; sceneId: string }
  | { type: "render"; jobId: string; renderId: string };

export const QUEUE_NAME = "bhakti-pipeline";

let conn: IORedis | null = null;
export function redis(): IORedis {
  if (!conn) {
    const url = process.env.REDIS_URL;
    if (!url) throw new AppError("Redis is not configured.", 503, "redis_missing", "Set REDIS_URL and start Redis (docker compose up -d).");
    conn = new IORedis(url, { maxRetriesPerRequest: null });
  }
  return conn;
}

let queue: Queue<PipelineJob> | null = null;
export function pipelineQueue() {
  if (!queue) queue = new Queue<PipelineJob>(QUEUE_NAME, { connection: redis() });
  return queue;
}

/**
 * Callers must only enqueue after moving the DB job into `queued` from a non-active state (the state machine is the
 * duplicate guard). The timestamp keeps a retry from being swallowed by an old failed job that has the same logical id.
 */
export async function enqueue(job: PipelineJob) {
  const id = `${job.type}-${job.jobId}-${Date.now()}`;
  await pipelineQueue().add(job.type, job, {
    jobId: id,
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 100,
    removeOnFail: 500,
  });
}
