import { describe, expect, it } from "vitest";
import { planDurations } from "@/lib/planning/duration-planner";
import { parseStoryPlan } from "@/lib/planning/scene-schema";
import { canTransition, progressOf } from "@/lib/jobs/state-machine";
import { validateRequest } from "@/lib/providers/video/capabilities";
import { chunkText } from "@/lib/providers/speech/chunking";
import { applyPronunciation } from "@/lib/providers/speech/pronunciation";

const base = { maxScenes: 60, maxStretch: 1.15 };

describe("duration planner", () => {
  it("hits the target exactly when possible", () => {
    const r = planDurations({ ...base, targetSec: 60, supportedDurations: [5, 10] });
    expect(r.totalSec).toBe(60);
    expect(r.exact).toBe(true);
    expect(r.clipDurations.every((d) => [5, 10].includes(d))).toBe(true);
  });
  it("requires approval when a large gap remains", () => {
    const r = planDurations({ ...base, targetSec: 7, supportedDurations: [10] });
    expect(r.exact).toBe(false);
    expect(r.needsApproval).toBe(true);
  });
  it("allows small stretch without approval", () => {
    const r = planDurations({ ...base, targetSec: 31, supportedDurations: [5, 10] });
    expect(r.totalSec).toBe(30);
    expect(r.needsApproval).toBe(false);
  });
  it("respects max scenes", () => {
    const r = planDurations({ ...base, maxScenes: 3, targetSec: 60, supportedDurations: [5, 10] });
    expect(r.clipDurations.length).toBeLessThanOrEqual(3);
    expect(r.needsApproval).toBe(true);
  });
});

describe("scene schema", () => {
  const valid = { title: "T", story: "S", scenes: [{ sceneNumber: 1, title: "A", durationSeconds: 5, visualPrompt: "A blue-skinned Krishna plays flute" }] };
  it("accepts fenced JSON", () => {
    expect(parseStoryPlan("```json\n" + JSON.stringify(valid) + "\n```").ok).toBe(true);
  });
  it("rejects malformed output without throwing", () => {
    expect(parseStoryPlan("not json").ok).toBe(false);
    expect(parseStoryPlan(JSON.stringify({ ...valid, scenes: [] })).ok).toBe(false);
  });
});

describe("state machine", () => {
  it("allows resume from failed and blocks nonsense", () => {
    expect(canTransition("failed", "queued")).toBe(true);
    expect(canTransition("completed", "rendering")).toBe(false);
    expect(canTransition("draft", "completed")).toBe(false);
  });
  it("progress is null when unmeasurable", () => {
    expect(progressOf(0, 0)).toBeNull();
    expect(progressOf(2, 4)).toBe(0.5);
  });
});

describe("capability validation", () => {
  const caps = { id: "m", supportedDurations: [5, 10], supportedResolutions: ["720p"], supportedAspectRatios: ["16:9"], pricingSkus: null, supportsFrameImages: null, supportsReferences: null, supportsAudio: false };
  it("flags each unsupported option", () => {
    const issues = validateRequest({ durationSec: 7, resolution: "1080p", aspectRatio: "9:16", generateAudio: true }, caps);
    expect(issues.map((i) => i.field).sort()).toEqual(["aspectRatio", "durationSec", "generateAudio", "resolution"]);
  });
  it("passes valid and flags unknown model", () => {
    expect(validateRequest({ durationSec: 5, resolution: "720p", aspectRatio: "16:9" }, caps)).toEqual([]);
    expect(validateRequest({ model: "x" }, undefined)).toHaveLength(1);
  });
});

describe("speech chunking", () => {
  it("never truncates or duplicates text", () => {
    const text = Array.from({ length: 80 }, (_, i) => `यह वाक्य संख्या ${i} है।`).join(" ");
    const chunks = chunkText(text, 200);
    expect(chunks.every((c) => c.length <= 200)).toBe(true);
    expect(chunks.join(" ")).toBe(text);
  });
  it("splits an oversized sentence", () => {
    const text = "word ".repeat(300).trim() + ".";
    const chunks = chunkText(text, 100);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toBe(text);
  });
  it("adds terminal punctuation", () => {
    expect(applyPronunciation("Shri Krishna")).toBe("Shree Krishna.");
    expect(applyPronunciation("कृष्ण")).toBe("कृष्ण।");
  });
});
