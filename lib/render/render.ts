import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";
import { ffmpeg, probe } from "./ffmpeg";
import { buildFinalGraph, outputSize, timelineStarts, type TimelineItem } from "./mix";
import { buildSrt } from "./subtitles";

export interface RenderScene {
  clipPath: string;
  targetSec: number;
  transition: string;
  narrationPath?: string;
  narrationText: string;
}

export interface RenderOptions {
  scenes: RenderScene[];
  aspect: string;
  height: number;
  fps: number;
  workDir: string;
  subtitles: { enabled: boolean; burnIn: boolean; fontSize: number };
  musicPath?: string;
  globalNarrationPath?: string;
  musicVolume: number;
  modelAudioVolume: number;
  maxStretch?: number;
}

export interface RenderOutput {
  videoPath: string;
  srtPath: string | null;
  thumbnailPath: string;
  durationSec: number;
  width: number;
  height: number;
  notes: string[];
}

/** Normalize one clip to the target size/fps/duration with stereo 48k audio (silent if the clip has none). */
async function normalizeClip(src: string, dst: string, effectiveSec: number, o: RenderOptions, notes: string[], idx: number) {
  const [w, h] = outputSize(o.aspect, o.height);
  const info = await probe(src);
  const maxStretch = o.maxStretch ?? env().MAX_CLIP_STRETCH;
  let vf = `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=${o.fps}`;
  if (info.durationSec > 0 && info.durationSec < effectiveSec - 0.05) {
    const ratio = effectiveSec / info.durationSec;
    if (ratio <= maxStretch) vf += `,setpts=${ratio.toFixed(4)}*PTS`;
    else {
      vf += `,tpad=stop_mode=clone:stop_duration=${(effectiveSec - info.durationSec).toFixed(3)}`;
      notes.push(`Scene ${idx + 1}: clip is ${info.durationSec.toFixed(1)}s for a ${effectiveSec.toFixed(1)}s slot; last frame held instead of over-stretching.`);
    }
  }
  const args = ["-i", src];
  if (!info.hasAudio) args.push("-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo");
  args.push(
    "-t", effectiveSec.toFixed(3),
    "-map", "0:v:0", "-map", info.hasAudio ? "0:a:0" : "1:a:0",
    "-vf", vf,
    "-af", "aresample=48000,aformat=channel_layouts=stereo,apad",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    dst,
  );
  await ffmpeg(args);
}

export async function renderTimeline(o: RenderOptions): Promise<RenderOutput> {
  if (!o.scenes.length) throw new Error("No scenes to render.");
  await mkdir(o.workDir, { recursive: true });
  const notes: string[] = [];
  const [w, h] = outputSize(o.aspect, o.height);

  // 1. Effective per-scene length: never shorter than its narration.
  const items: TimelineItem[] = [];
  const normalized: string[] = [];
  const narrDur: (number | null)[] = [];
  for (let i = 0; i < o.scenes.length; i++) {
    const s = o.scenes[i];
    let nd: number | null = null;
    if (s.narrationPath) nd = (await probe(s.narrationPath)).durationSec;
    narrDur.push(nd);
    const eff = Math.max(s.targetSec, nd ? nd + 0.25 : 0);
    if (nd && eff > s.targetSec + 0.01) notes.push(`Scene ${i + 1}: narration (${nd.toFixed(1)}s) is longer than the planned ${s.targetSec}s; scene extended.`);
    const dst = path.join(o.workDir, `n${i}.mp4`);
    await normalizeClip(s.clipPath, dst, eff, o, notes, i);
    normalized.push(dst);
    items.push({ durationSec: eff, transition: s.transition, hasNarration: Boolean(s.narrationPath), narrationDurSec: nd ?? undefined });
  }

  // 2. Subtitles from the approved narration text.
  const { starts, total } = timelineStarts(items);
  let srtPath: string | null = null;
  if (o.subtitles.enabled) {
    const srt = buildSrt(o.scenes.map((s, i) => ({ startSec: starts[i], durationSec: narrDur[i] ?? items[i].durationSec, text: s.narrationText })));
    if (srt.trim()) {
      srtPath = path.join(o.workDir, "subs.srt");
      await writeFile(srtPath, srt, "utf8");
    }
  }

  // 3. Final graph + encode.
  const inputs: string[] = [];
  normalized.forEach((f) => inputs.push("-i", f));
  let next = normalized.length;
  const narrationIdx: (number | null)[] = o.scenes.map((s) => {
    if (!s.narrationPath) return null;
    inputs.push("-i", s.narrationPath);
    return next++;
  });
  let globalIdx: number | null = null;
  if (o.globalNarrationPath) {
    inputs.push("-i", o.globalNarrationPath);
    globalIdx = next++;
  }
  let musicIdx: number | null = null;
  if (o.musicPath) {
    inputs.push("-i", o.musicPath);
    musicIdx = next++;
  }
  const burn = Boolean(srtPath && o.subtitles.burnIn);
  const graph = buildFinalGraph({
    items,
    narrationInputIndex: narrationIdx,
    musicInputIndex: musicIdx,
    globalNarrationInputIndex: globalIdx,
    modelAudioVolume: o.modelAudioVolume,
    musicVolume: o.musicVolume,
    burnSubtitles: burn,
    subtitleStyle: `FontSize=${o.subtitles.fontSize},Outline=2,Shadow=0,MarginV=${Math.round(h * 0.08)},Alignment=2`,
    size: [w, h],
    fps: o.fps,
  });
  const videoPath = path.join(o.workDir, "final.mp4");
  await ffmpeg(
    [
      ...inputs,
      "-filter_complex", graph,
      "-map", "[vout]", "-map", "[aout]",
      "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(o.fps),
      "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
      "-movflags", "+faststart",
      "final.mp4",
    ],
    30 * 60_000,
    o.workDir, // cwd so the subtitles filter can use a relative filename (no path escaping)
  );

  const thumbnailPath = path.join(o.workDir, "thumb.jpg");
  await ffmpeg(["-ss", String(Math.min(1, total / 2)), "-i", videoPath, "-frames:v", "1", "-q:v", "3", thumbnailPath]);
  const out = await probe(videoPath);
  return { videoPath, srtPath, thumbnailPath, durationSec: out.durationSec, width: out.width ?? w, height: out.height ?? h, notes };
}

