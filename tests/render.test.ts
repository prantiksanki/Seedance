import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ffmpeg, probe } from "@/lib/render/ffmpeg";
import { renderTimeline } from "@/lib/render/render";
import { buildFinalGraph, outputSize, timelineStarts } from "@/lib/render/mix";
import { buildSrt, srtTime } from "@/lib/render/subtitles";

describe("render pure helpers", () => {
  it("formats SRT times and builds cues from narration", () => {
    expect(srtTime(3661.5)).toBe("01:01:01,500");
    const srt = buildSrt([{ startSec: 0, durationSec: 4, text: "Shri Krishna played the flute. The cows gathered around him." }]);
    expect(srt).toContain("00:00:00,000 -->");
    expect(srt.split("\n\n").length).toBeGreaterThanOrEqual(1);
  });
  it("accounts for cross-fade overlap in timeline", () => {
    const { starts, total } = timelineStarts([
      { durationSec: 5, transition: "dissolve", hasNarration: false },
      { durationSec: 5, transition: "cut", hasNarration: false },
    ]);
    expect(starts).toEqual([0, 4.5]);
    expect(total).toBeCloseTo(9.5);
  });
  it("maps aspect to real pixel sizes", () => {
    expect(outputSize("9:16", 720)).toEqual([720, 1280]);
    expect(() => outputSize("4:3", 720)).toThrow();
  });
  it("builds a graph with ducking only when narration exists", () => {
    const base = { items: [{ durationSec: 5, transition: "cut", hasNarration: true }], musicInputIndex: null, modelAudioVolume: 1, musicVolume: 0.2, burnSubtitles: false, size: [720, 1280] as [number, number], fps: 24 };
    expect(buildFinalGraph({ ...base, narrationInputIndex: [1] })).toContain("sidechaincompress");
    expect(buildFinalGraph({ ...base, narrationInputIndex: [null] })).not.toContain("sidechaincompress");
  });
});

describe("ffmpeg render (local, no network)", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "bm-render-"));
    for (const [i, color] of ["red", "blue"].entries()) {
      await ffmpeg(["-f", "lavfi", "-i", `color=c=${color}:s=640x360:d=3:r=24`, "-f", "lavfi", "-i", "sine=f=440:d=3", "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", path.join(dir, `clip${i}.mp4`)]);
    }
    await ffmpeg(["-f", "lavfi", "-i", "sine=f=220:d=2", path.join(dir, "narr.wav")]);
  }, 120_000);
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it("encodes real vertical 9:16 output with audio and subtitles", async () => {
    const out = await renderTimeline({
      scenes: [
        { clipPath: path.join(dir, "clip0.mp4"), targetSec: 3, transition: "dissolve", narrationPath: path.join(dir, "narr.wav"), narrationText: "Hello devotees. Welcome to the story." },
        { clipPath: path.join(dir, "clip1.mp4"), targetSec: 3, transition: "cut", narrationText: "" },
      ],
      aspect: "9:16",
      height: 480,
      fps: 24,
      workDir: path.join(dir, "work"),
      subtitles: { enabled: true, burnIn: true, fontSize: 28 },
      musicVolume: 0.2,
      modelAudioVolume: 0.5,
    });
    const info = await probe(out.videoPath);
    expect([info.width, info.height]).toEqual([480, 854]);
    expect(info.hasAudio).toBe(true);
    expect(info.durationSec).toBeGreaterThan(5);
    expect(info.durationSec).toBeLessThan(6.5);
    expect(out.srtPath).not.toBeNull();
    expect(await readFile(out.srtPath!, "utf8")).toContain("Hello devotees.");
  }, 180_000);
});
