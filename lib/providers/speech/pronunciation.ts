/**
 * Pronunciation-conscious normalisation. Latin-script names are respelled so Indic TTS voices read them
 * naturally; Devanagari input is left untouched. Users can add overrides per project.
 */
const DEFAULT_RESPELL: Record<string, string> = {
  "Shri Krishna": "Shree Krishna",
  Mahadev: "Mahaa-dev",
  Jagannath: "Jagannaath",
  Balabhadra: "Bala-bhadra",
  Subhadra: "Su-bhadra",
  Kurukshetra: "Kuru-kshetra",
  Hanuman: "Hanumaan",
};

export function applyPronunciation(text: string, overrides: Record<string, string> = {}): string {
  const map = { ...DEFAULT_RESPELL, ...overrides };
  let out = text;
  for (const [from, to] of Object.entries(map)) {
    out = out.replace(new RegExp(`\\b${from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g"), to);
  }
  // Ensure terminal punctuation for natural pauses.
  out = out.trim();
  if (out && !/[.!?।॥]$/.test(out)) out += out.match(/[ऀ-ॿ]/) ? "।" : ".";
  return out;
}
