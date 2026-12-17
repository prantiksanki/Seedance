import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const storageDir = path.join(tmpdir(), `bm-store-${process.pid}`);
process.env.STORAGE_LOCAL_DIR = storageDir;
process.env.STORAGE_DRIVER = "local";
process.env.OPENROUTER_API_KEY = "sk-or-test-secret-123456";

import { db } from "@/lib/db";
import { generateScene, runGenerate, timing } from "@/lib/jobs/orchestrator";
import { __setProviders } from "@/lib/providers/registry";
import { ownedProject, ownedScene } from "@/lib/authz";
import { ProviderError, redact } from "@/lib/errors";
import type { GenerateVideoRequest, VideoJob, VideoProvider } from "@/lib/providers/video/types";

class MockVideo implements VideoProvider {
  id = "mock";
  submitted: GenerateVideoRequest[] = [];
  polls = 0;
  failNext = false;
  statuses: VideoJob["status"][] = ["in_progress", "completed"];
  isConfigured = () => true;
  async getCapabilities() {
    return [{ id: "test/model", supportedDurations: [5, 10], supportedResolutions: ["720p"], supportedAspectRatios: ["16:9", "9:16"], pricingSkus: null, supportsFrameImages: null, supportsReferences: null, supportsAudio: null }];
  }
  async generateVideo(req: GenerateVideoRequest) {
    this.submitted.push(req);
    return { jobId: `prov-${this.submitted.length}` };
  }
  async getJobStatus(jobId: string): Promise<VideoJob> {
    this.polls++;
    if (this.failNext) return { id: jobId, status: "failed", error: "content policy" };
    const s = this.statuses[Math.min(this.polls - 1, this.statuses.length - 1)];
    return { id: jobId, status: s, costUsd: 0.5 };
  }
  async cancelJob() { return false; }
  async retrieveOutput() { return { data: new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 1, 2, 3]), mimeType: "video/mp4" }; }
  async estimateCost() { return null; }
}

const tag = `t${Date.now()}`;
let userA: string, userB: string, projectId: string, sceneIds: string[];
const mock = new MockVideo();

async function makeJob(userId = userA) {
  return db().generationJob.create({ data: { userId, projectId, type: "generate", state: "queued", totalUnits: sceneIds.length } });
}

beforeAll(async () => {
  timing.pollMs = 1;
  timing.sleep = async () => undefined;
  __setProviders(mock, null);
  const a = await db().user.create({ data: { email: `${tag}-a@test.dev`, passwordHash: "x" } });
  const b = await db().user.create({ data: { email: `${tag}-b@test.dev`, passwordHash: "x" } });
  userA = a.id;
  userB = b.id;
});

beforeEach(async () => {
  mock.submitted = [];
  mock.polls = 0;
  mock.failNext = false;
  if (projectId) await db().project.delete({ where: { id: projectId } });
  const p = await db().project.create({
    data: {
      userId: userA, title: "T", topic: "topic", targetDurationSec: 10, videoModel: "test/model", resolution: "720p", aspectRatio: "16:9",
      settings: { narration: { mode: "none", voice: "shubh", pace: 1 } },
      scenes: { create: [0, 1].map((i) => ({ position: i, title: `S${i}`, durationSec: 5, visualPrompt: "A calm river at dawn with Krishna" })) },
    },
    include: { scenes: { orderBy: { position: "asc" } } },
  });
  projectId = p.id;
  sceneIds = p.scenes.map((s) => s.id);
});

afterAll(async () => {
  await db().user.deleteMany({ where: { id: { in: [userA, userB] } } });
  await rm(storageDir, { recursive: true, force: true });
  await rm(await mkdtemp(path.join(tmpdir(), "x-")), { recursive: true, force: true });
});

describe("scene generation", () => {
  it("submits once, polls, stores the clip, records usage", async () => {
    const job = await makeJob();
    expect(await generateScene(job.id, sceneIds[0])).toBe("completed");
    expect(mock.submitted).toHaveLength(1);
    expect(mock.submitted[0].generateAudio).toBe(false); // no model audio when narration is "none"
    const scene = await db().scene.findUniqueOrThrow({ where: { id: sceneIds[0] } });
    expect(scene.status).toBe("completed");
    expect(scene.clipAssetId).toBeTruthy();
    const usage = await db().usageRecord.findFirst({ where: { projectId, provider: "openrouter" } });
    expect(usage?.cost).toBe(0.5);
  });

  it("resumes a persisted provider job instead of resubmitting (no duplicate charge)", async () => {
    await db().sceneGeneration.create({ data: { sceneId: sceneIds[0], attempt: 1, model: "test/model", durationSec: 5, status: "generating", providerJobId: "prov-existing" } });
    const job = await makeJob();
    expect(await generateScene(job.id, sceneIds[0])).toBe("completed");
    expect(mock.submitted).toHaveLength(0);
  });

  it("skips already-completed scenes and only retries failed ones", async () => {
    const job1 = await makeJob();
    await runGenerate(job1.id);
    expect(mock.submitted).toHaveLength(2);

    // Make scene 1 fail on the next run; scene 0 stays completed.
    await db().scene.update({ where: { id: sceneIds[1] }, data: { status: "failed", clipAssetId: null } });
    await db().sceneGeneration.updateMany({ where: { sceneId: sceneIds[1] }, data: { status: "failed", error: "boom" } });
    mock.polls = 0;
    const job2 = await makeJob();
    await runGenerate(job2.id);
    expect(mock.submitted).toHaveLength(3); // exactly one new paid submission
    const done = await db().scene.findMany({ where: { projectId } });
    expect(done.every((s) => s.status === "completed")).toBe(true);
    expect((await db().generationJob.findUniqueOrThrow({ where: { id: job2.id } })).state).toBe("completed");
  });

  it("marks the scene and job failed when the provider reports failure, without resubmitting", async () => {
    mock.failNext = true;
    const job = await makeJob();
    await runGenerate(job.id);
    const j = await db().generationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(j.state).toBe("failed");
    expect(j.errorHint).toMatch(/won't be charged again/);
    expect(mock.submitted).toHaveLength(2);
    const g = await db().sceneGeneration.findFirst({ where: { sceneId: sceneIds[0] } });
    expect(g?.error).toBe("content policy");
  });

  it("rejects impossible combinations before submitting", async () => {
    await db().project.update({ where: { id: projectId }, data: { resolution: "1080p" } });
    const job = await makeJob();
    expect(await generateScene(job.id, sceneIds[0])).toBe("failed");
    expect(mock.submitted).toHaveLength(0);
    const g = await db().sceneGeneration.findFirst({ where: { sceneId: sceneIds[0] } });
    expect(g?.error).toMatch(/1080p/);
  });

  it("stops polling when the job is cancelled", async () => {
    mock.statuses = ["in_progress"];
    const job = await makeJob();
    await db().generationJob.update({ where: { id: job.id }, data: { state: "cancelled" } });
    expect(await generateScene(job.id, sceneIds[0])).toBe("cancelled");
    mock.statuses = ["in_progress", "completed"];
  });
});

describe("ownership isolation", () => {
  it("never returns another user's project or scene, even with a valid id", async () => {
    await expect(ownedProject(userB, projectId)).rejects.toMatchObject({ status: 404 });
    await expect(ownedScene(userB, sceneIds[0])).rejects.toMatchObject({ status: 404 });
    expect((await ownedProject(userA, projectId)).id).toBe(projectId);
  });
});

describe("secrets", () => {
  it("redacts configured keys and bearer tokens from error text", () => {
    const msg = redact("failed: Bearer abc.def-123 and key sk-or-test-secret-123456 leaked");
    expect(msg).not.toContain("sk-or-test-secret-123456");
    expect(msg).not.toContain("abc.def-123");
    expect(new ProviderError("openrouter", redact("x"), 500).message).toBe("x");
  });
});
