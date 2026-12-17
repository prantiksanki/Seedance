export interface SceneGen { id: string; attempt: number; status: string; error: string | null; cost: number | null; providerJobId: string | null }
export interface SceneT {
  id: string; position: number; title: string; durationSec: number; narrationText: string; visualPrompt: string; negativePrompt: string | null;
  cameraMovement: string | null; transition: string; status: string; clipUrl: string | null; narrationUrl: string | null; generations: SceneGen[];
}
export interface CharacterT { id: string; name: string; appearance: string; skinTone: string | null; clothing: string | null; hairstyle: string | null; attributes: string | null; palette: string | null; consistency: string | null }
export interface JobT { id: string; type: string; state: string; stage: string | null; error: string | null; errorHint: string | null; doneUnits: number; totalUnits: number; createdAt: string }
export interface ProjectT {
  id: string; title: string; topic: string; status: string; language: string; targetDurationSec: number; actualDurationSec: number | null; aspectRatio: string; resolution: string;
  fps: number; style: string; videoModel: string | null; storyText: string | null; planApproved: boolean; settings: Record<string, unknown>;
  characters: CharacterT[]; scenes: SceneT[]; jobs: JobT[];
}
export const ACTIVE_STATES = new Set(["queued", "planning", "generating_script", "generating_audio", "generating_scenes", "processing_video", "rendering"]);
