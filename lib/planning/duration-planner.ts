export interface PlanInput {
  targetSec: number;
  supportedDurations: number[]; // seconds per clip the model accepts
  maxScenes: number;
  maxStretch: number; // e.g. 1.15 => clip may be slowed/stretched by up to 15%
  preferredClipSec?: number;
}

export interface PlanResult {
  clipDurations: number[];
  totalSec: number;
  targetSec: number;
  diffSec: number; // total - target
  exact: boolean;
  needsApproval: boolean;
  warnings: string[];
}

/**
 * Pick clip lengths (each from the model's supported durations) whose sum is closest to target.
 * Prefers fewer, longer scenes near preferredClipSec; never exceeds maxScenes.
 * Only closes small gaps by stretching (<= maxStretch); otherwise flags needsApproval.
 */
export function planDurations(input: PlanInput): PlanResult {
  const { targetSec, maxScenes, maxStretch } = input;
  const opts = [...new Set(input.supportedDurations)].filter((d) => d > 0).sort((a, b) => a - b);
  if (opts.length === 0) throw new Error("Model reports no supported durations.");
  if (targetSec <= 0) throw new Error("Target duration must be positive.");
  const warnings: string[] = [];
  const preferred = input.preferredClipSec ?? opts[Math.min(opts.length - 1, Math.floor(opts.length / 2))];

  // DP over total seconds (integers): best[t] = min scene-count/penalty way to reach exactly t.
  const limit = targetSec + Math.max(...opts);
  const INF = Number.POSITIVE_INFINITY;
  const cost = new Array<number>(limit + 1).fill(INF);
  const count = new Array<number>(limit + 1).fill(0);
  const prev = new Array<number>(limit + 1).fill(-1);
  cost[0] = 0;
  for (let t = 1; t <= limit; t++) {
    for (const d of opts) {
      if (t - d < 0 || cost[t - d] === INF || count[t - d] + 1 > maxScenes) continue;
      const c = cost[t - d] + 1 + Math.abs(d - preferred) * 0.01;
      if (c < cost[t]) {
        cost[t] = c;
        count[t] = count[t - d] + 1;
        prev[t] = d;
      }
    }
  }

  let bestT = -1;
  let bestScore = INF;
  for (let t = 1; t <= limit; t++) {
    if (cost[t] === INF) continue;
    const score = Math.abs(t - targetSec) * 100 + cost[t];
    if (score < bestScore) {
      bestScore = score;
      bestT = t;
    }
  }
  if (bestT < 0) {
    throw new Error(`Cannot reach ${targetSec}s with at most ${maxScenes} scenes of ${opts.join("/")}s.`);
  }

  const clipDurations: number[] = [];
  for (let t = bestT; t > 0; t -= prev[t]) clipDurations.push(prev[t]);
  clipDurations.reverse();

  const diffSec = bestT - targetSec;
  const exact = diffSec === 0;
  let needsApproval = false;
  if (!exact) {
    const ratio = diffSec < 0 ? targetSec / bestT : bestT / targetSec;
    if (ratio > maxStretch) {
      needsApproval = true;
      warnings.push(
        `The selected model cannot hit ${targetSec}s exactly. Closest plan is ${bestT}s (${diffSec > 0 ? "+" : ""}${diffSec}s). Approve the revised length or change the target.`,
      );
    } else {
      warnings.push(`Plan totals ${bestT}s; the final edit will be adjusted by ${Math.round((ratio - 1) * 100)}% to reach ${targetSec}s.`);
    }
  }
  if (clipDurations.length === maxScenes && bestT < targetSec) warnings.push("Scene limit reached before the target was met.");
  return { clipDurations, totalSec: bestT, targetSec, diffSec, exact, needsApproval, warnings };
}
