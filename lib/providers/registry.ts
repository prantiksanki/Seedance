import { OpenRouterSeedanceProvider } from "./video/openrouter-seedance";
import { SarvamSpeechProvider } from "./speech/sarvam";
import type { VideoProvider } from "./video/types";
import type { SpeechProvider } from "./speech/types";

let video: VideoProvider | null = null;
let speech: SpeechProvider | null = null;

export const videoProvider = () => (video ??= new OpenRouterSeedanceProvider());
export const speechProvider = () => (speech ??= new SarvamSpeechProvider());

/** Tests inject mocks here; production code never does. */
export function __setProviders(v: VideoProvider | null, s: SpeechProvider | null) {
  video = v;
  speech = s;
}
