import { spawn } from "node:child_process";
import { env } from "@/lib/env";

export interface RunResult {
  stdout: string;
  stderr: string;
}

/** Runs a binary with an argv array (no shell, so user text can never be interpreted as a command). */
export function run(bin: string, args: string[], opts: { timeoutMs?: number; cwd?: string } = {}): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { shell: false, windowsHide: true, cwd: opts.cwd });
    let stdout = "";
    let stderr = "";
    const timer = opts.timeoutMs ? setTimeout(() => child.kill("SIGKILL"), opts.timeoutMs) : null;
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => {
      stderr += d;
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000);
    });
    child.on("error", (e) => {
      if (timer) clearTimeout(timer);
      reject(new Error(`Could not start ${bin}: ${e.message}`));
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${bin} exited with code ${code}: ${stderr.slice(-800)}`));
    });
  });
}

export const ffmpeg = (args: string[], timeoutMs = 15 * 60_000, cwd?: string) =>
  run(env().FFMPEG_PATH, ["-hide_banner", "-y", ...args], { timeoutMs, cwd });

export interface MediaInfo {
  durationSec: number;
  width?: number;
  height?: number;
  hasAudio: boolean;
}

export async function probe(file: string): Promise<MediaInfo> {
  const { stdout } = await run(env().FFPROBE_PATH, ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", file], { timeoutMs: 60_000 });
  const j = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: { codec_type: string; width?: number; height?: number; duration?: string }[];
  };
  const v = j.streams?.find((s) => s.codec_type === "video");
  const a = j.streams?.find((s) => s.codec_type === "audio");
  const durationSec = Number(j.format?.duration ?? v?.duration ?? a?.duration ?? 0);
  return { durationSec, width: v?.width, height: v?.height, hasAudio: Boolean(a) };
}

/** Concatenate WAV files with identical params losslessly (re-encodes to a uniform PCM stream). */
export async function concatAudio(inputs: string[], output: string) {
  if (inputs.length === 1) {
    await ffmpeg(["-i", inputs[0], "-c:a", "pcm_s16le", output]);
    return;
  }
  const args: string[] = [];
  for (const i of inputs) args.push("-i", i);
  const filter = inputs.map((_, i) => `[${i}:a]`).join("") + `concat=n=${inputs.length}:v=0:a=1[out]`;
  await ffmpeg([...args, "-filter_complex", filter, "-map", "[out]", "-c:a", "pcm_s16le", output]);
}
