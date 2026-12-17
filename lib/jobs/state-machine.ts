export const JOB_STATES = [
  "draft",
  "queued",
  "planning",
  "generating_script",
  "generating_audio",
  "generating_scenes",
  "processing_video",
  "rendering",
  "completed",
  "failed",
  "cancelled",
] as const;
export type JobStateName = (typeof JOB_STATES)[number];

const ACTIVE: JobStateName[] = [
  "queued",
  "planning",
  "generating_script",
  "generating_audio",
  "generating_scenes",
  "processing_video",
  "rendering",
];

const TRANSITIONS: Record<JobStateName, JobStateName[]> = {
  draft: ["queued", "cancelled"],
  queued: ["planning", "generating_script", "generating_audio", "generating_scenes", "rendering", "failed", "cancelled"],
  planning: ["generating_script", "generating_audio", "generating_scenes", "failed", "cancelled"],
  generating_script: ["generating_audio", "generating_scenes", "completed", "failed", "cancelled"],
  generating_audio: ["generating_scenes", "processing_video", "rendering", "completed", "failed", "cancelled"],
  generating_scenes: ["generating_audio", "processing_video", "rendering", "completed", "failed", "cancelled"],
  processing_video: ["rendering", "completed", "failed", "cancelled"],
  rendering: ["completed", "failed", "cancelled"],
  completed: ["queued"],
  failed: ["queued"], // resume / retry
  cancelled: ["queued"],
};

export const isActive = (s: JobStateName) => ACTIVE.includes(s);
export const isTerminal = (s: JobStateName) => s === "completed" || s === "failed" || s === "cancelled";

export function canTransition(from: JobStateName, to: JobStateName): boolean {
  return from === to || TRANSITIONS[from].includes(to);
}

export function assertTransition(from: JobStateName, to: JobStateName) {
  if (!canTransition(from, to)) throw new Error(`Invalid job transition ${from} -> ${to}`);
}

/** Honest progress: only completed units over total units; null when nothing is measurable. */
export function progressOf(doneUnits: number, totalUnits: number): number | null {
  if (totalUnits <= 0) return null;
  return Math.min(1, Math.max(0, doneUnits / totalUnits));
}
