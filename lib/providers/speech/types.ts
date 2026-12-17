export interface Voice {
  id: string;
  label: string;
  model: string;
  languages: string[];
}

export interface SynthesizeRequest {
  text: string;
  languageCode: string;
  voice: string;
  pace?: number;
  model?: string;
  pronunciationOverrides?: Record<string, string>;
}

export interface SynthesizedAudio {
  wav: Uint8Array;
  durationSec: number;
  chunks: number;
  characters: number;
  requestIds: string[];
}

export interface SpeechProvider {
  readonly id: string;
  isConfigured(): boolean;
  getVoices(): Promise<Voice[]>;
  synthesizeSpeech(req: SynthesizeRequest): Promise<SynthesizedAudio>;
  /** Sarvam REST TTS is synchronous. */
  getJobStatus?(jobId: string): Promise<never>;
  retrieveAudio?(jobId: string): Promise<never>;
  estimateCost(characters: number): number | null;
}
