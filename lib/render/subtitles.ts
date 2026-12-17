export interface SubtitleScene {
  startSec: number;
  durationSec: number;
  text: string;
}

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, "0");

export function srtTime(sec: number): string {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
}

/** Split narration into caption lines (<= maxChars) at sentence/word boundaries, timing proportional to length. */
export function splitCaption(text: string, maxChars = 42): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if (cur && (cur + " " + w).length > maxChars) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? cur + " " + w : w;
    if (/[.!?।॥]$/.test(w) && cur.length > maxChars * 0.5) {
      lines.push(cur);
      cur = "";
    }
  }
  if (cur) lines.push(cur);
  // Two lines per cue.
  const cues: string[] = [];
  for (let i = 0; i < lines.length; i += 2) cues.push(lines.slice(i, i + 2).join("\n"));
  return cues;
}

/** Subtitles are generated from the approved narration script, not from audio recognition. */
export function buildSrt(scenes: SubtitleScene[]): string {
  let n = 1;
  const out: string[] = [];
  for (const sc of scenes) {
    if (!sc.text.trim()) continue;
    const cues = splitCaption(sc.text);
    const weights = cues.map((c) => c.replace(/\s/g, "").length || 1);
    const total = weights.reduce((a, b) => a + b, 0);
    let t = sc.startSec;
    cues.forEach((cue, i) => {
      const d = (weights[i] / total) * sc.durationSec;
      out.push(`${n++}\n${srtTime(t)} --> ${srtTime(t + d)}\n${cue}\n`);
      t += d;
    });
  }
  return out.join("\n");
}
