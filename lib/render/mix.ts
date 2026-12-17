export const ASPECT_DIMS: Record<string, Record<number, [number, number]>> = {
  "16:9": { 480: [854, 480], 720: [1280, 720], 1080: [1920, 1080] },
  "9:16": { 480: [480, 854], 720: [720, 1280], 1080: [1080, 1920] },
  "1:1": { 480: [480, 480], 720: [720, 720], 1080: [1080, 1080] },
};

export function outputSize(aspect: string, height: number): [number, number] {
  const row = ASPECT_DIMS[aspect];
  if (!row) throw new Error(`Unsupported aspect ratio ${aspect}`);
  const key = height <= 480 ? 480 : height <= 720 ? 720 : 1080;
  return row[key];
}

export const XFADE: Record<string, { name: string; sec: number }> = {
  cut: { name: "fade", sec: 0.05 },
  fade: { name: "fade", sec: 0.5 },
  dissolve: { name: "dissolve", sec: 0.5 },
  wipe: { name: "wipeleft", sec: 0.5 },
};

export interface TimelineItem {
  durationSec: number; // normalized clip length
  transition: string; // transition INTO the next clip
  narrationDurSec?: number;
  hasNarration: boolean;
}

/** Clip start times on the final timeline, accounting for cross-fade overlap. */
export function timelineStarts(items: TimelineItem[]): { starts: number[]; total: number } {
  const starts: number[] = [];
  let t = 0;
  items.forEach((it, i) => {
    starts.push(t);
    const overlap = i < items.length - 1 ? Math.min(XFADE[it.transition]?.sec ?? 0.5, it.durationSec / 2) : 0;
    t += it.durationSec - overlap;
  });
  const last = items[items.length - 1];
  return { starts, total: last ? starts[starts.length - 1] + last.durationSec : 0 };
}

export interface MixGraphInput {
  items: TimelineItem[];
  /** Input index of the first narration file for each item with narration (inputs are appended in order). */
  narrationInputIndex: (number | null)[];
  musicInputIndex: number | null;
  /** One uploaded narration track spanning the whole video, placed at t=0. */
  globalNarrationInputIndex?: number | null;
  modelAudioVolume: number;
  musicVolume: number;
  burnSubtitles: boolean;
  subtitleStyle?: string;
  size: [number, number];
  fps: number;
}

/**
 * Build the final filter_complex. Inputs 0..N-1 are normalized clips (video+audio). Narration / music follow.
 * Output labels: [vout] [aout]. Music and clip audio are ducked under narration via sidechain compression.
 */
export function buildFinalGraph(i: MixGraphInput): string {
  const n = i.items.length;
  const f: string[] = [];
  const { starts, total } = timelineStarts(i.items);

  // Video xfade chain.
  let vlabel = "[0:v]";
  let acc = i.items[0].durationSec;
  for (let k = 1; k < n; k++) {
    const x = XFADE[i.items[k - 1].transition] ?? XFADE.dissolve;
    const dur = Math.min(x.sec, i.items[k - 1].durationSec / 2, i.items[k].durationSec / 2);
    const offset = acc - dur;
    f.push(`${vlabel}[${k}:v]xfade=transition=${x.name}:duration=${dur.toFixed(3)}:offset=${offset.toFixed(3)}[v${k}]`);
    vlabel = `[v${k}]`;
    acc = offset + i.items[k].durationSec;
  }
  f.push(i.burnSubtitles ? `${vlabel}subtitles=filename=subs.srt${i.subtitleStyle ? `:force_style='${i.subtitleStyle}'` : ""}[vout]` : `${vlabel}null[vout]`);

  // Clip audio chain (acrossfade mirrors the video overlaps).
  let alabel = "[0:a]";
  for (let k = 1; k < n; k++) {
    const x = XFADE[i.items[k - 1].transition] ?? XFADE.dissolve;
    const dur = Math.min(x.sec, i.items[k - 1].durationSec / 2, i.items[k].durationSec / 2);
    f.push(`${alabel}[${k}:a]acrossfade=d=${dur.toFixed(3)}[ca${k}]`);
    alabel = `[ca${k}]`;
  }
  f.push(`${alabel}volume=${i.modelAudioVolume}[clipaudio]`);

  // Narration: delay each file to its scene start, then sum.
  const narrLabels: string[] = [];
  i.narrationInputIndex.forEach((idx, k) => {
    if (idx === null) return;
    const ms = Math.round(starts[k] * 1000);
    f.push(`[${idx}:a]aresample=48000,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[n${k}]`);
    narrLabels.push(`[n${k}]`);
  });

  if (i.globalNarrationInputIndex != null) {
    f.push(`[${i.globalNarrationInputIndex}:a]aresample=48000,aformat=channel_layouts=stereo[ng]`);
    narrLabels.push("[ng]");
  }

  const bed: string[] = ["[clipaudio]"];
  if (i.musicInputIndex !== null) {
    f.push(`[${i.musicInputIndex}:a]aresample=48000,aformat=channel_layouts=stereo,aloop=loop=-1:size=2e9,atrim=0:${total.toFixed(3)},volume=${i.musicVolume}[music]`);
    bed.push("[music]");
  }
  f.push(bed.length > 1 ? `${bed.join("")}amix=inputs=${bed.length}:normalize=0[bedmix]` : `[clipaudio]anull[bedmix]`);

  if (narrLabels.length) {
    f.push(narrLabels.length > 1 ? `${narrLabels.join("")}amix=inputs=${narrLabels.length}:normalize=0[narr]` : `${narrLabels[0]}anull[narr]`);
    f.push(`[narr]asplit=2[narrsc][narrmix]`);
    f.push(`[bedmix][narrsc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[ducked]`);
    f.push(`[ducked][narrmix]amix=inputs=2:normalize=0:duration=longest[mixed]`);
  } else {
    f.push(`[bedmix]anull[mixed]`);
  }
  f.push(`[mixed]loudnorm=I=-16:TP=-1.5:LRA=11[aout]`);
  return f.join(";");
}
