import { env } from "@/lib/env";
import { ProviderError } from "@/lib/errors";
import { parseStoryPlan, type ScenePlanItem, type StoryPlan } from "./scene-schema";
import type { CharacterLike } from "./prompt-builder";

export interface StoryRequest {
  topic: string;
  brief?: string;
  language: string;
  style: string;
  clipDurations: number[];
  characters: (CharacterLike)[];
}

export interface TextProvider {
  readonly id: string;
  isConfigured(): boolean;
  generateStoryPlan(req: StoryRequest): Promise<StoryPlan>;
}

/** Split user-written narration into one chunk per planned clip, on sentence boundaries. */
export function splitIntoScenes(story: string, count: number): string[] {
  const sentences = story.replace(/\s+/g, " ").trim().match(/[^.!?।॥]+[.!?।॥]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  if (!sentences.length) return Array(count).fill("");
  const out: string[][] = Array.from({ length: count }, () => []);
  sentences.forEach((s, i) => out[Math.min(count - 1, Math.floor((i * count) / sentences.length))].push(s));
  return out.map((g) => g.join(" "));
}

/**
 * Manual planner: no AI involved. Narration comes verbatim from the user's story; visual prompts are *drafts*
 * (the narration text + character names) that the user is expected to review and refine.
 */
export function planFromStory(story: string, req: StoryRequest): ScenePlanItem[] {
  const parts = splitIntoScenes(story, req.clipDurations.length);
  return req.clipDurations.map((d, i) => ({
    sceneNumber: i + 1,
    title: `Scene ${i + 1}`,
    durationSeconds: d,
    narrationText: parts[i],
    visualPrompt: `${parts[i] ? `Illustrate: ${parts[i]}` : `Scene ${i + 1} of "${req.topic}"`} Show ${req.characters.map((c) => c.name).join(" and ") || "the characters"} in a single clear moment with expressive faces and a stylized environment.`,
    characterIds: req.characters.map((c) => c.id),
    referenceAssetIds: [],
    transition: "dissolve" as const,
    cameraMovement: i === 0 ? "slow push-in" : "gentle pan",
  }));
}

/** Optional LLM planner via OpenRouter chat completions (TEXT_MODEL). Output is Zod-validated; one repair attempt. */
export class OpenRouterTextProvider implements TextProvider {
  readonly id = "openrouter-text";
  isConfigured() {
    return Boolean(env().OPENROUTER_API_KEY && env().TEXT_MODEL);
  }

  private async chat(messages: { role: string; content: string }[]) {
    const e = env();
    const res = await fetch(`${e.OPENROUTER_BASE_URL}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${e.OPENROUTER_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: e.TEXT_MODEL, messages, response_format: { type: "json_object" } }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) throw new ProviderError("openrouter", `Text model error ${res.status}`, res.status, res.status >= 500 || res.status === 429);
    const j = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return j.choices?.[0]?.message?.content ?? "";
  }

  async generateStoryPlan(req: StoryRequest): Promise<StoryPlan> {
    const system = `You write respectful Hindu devotional animation stories. Never present invented dialogue as scripture. Reply with ONLY JSON: {"title":string,"story":string,"characters":[{"id","name","appearance","clothing","attributes"}],"scenes":[{"sceneNumber":int,"title","durationSeconds":int,"narrationText" (in language ${req.language}),"visualPrompt" (English, one clear action, no on-screen text),"negativePrompt","cameraMovement","characterIds":[],"transition":"cut|dissolve|fade|wipe"}]}. Produce exactly ${req.clipDurations.length} scenes with durationSeconds = ${JSON.stringify(req.clipDurations)} in order.`;
    const user = `Topic: ${req.topic}\nBrief: ${req.brief ?? "-"}\nStyle: ${req.style}\nKnown characters: ${req.characters.map((c) => `${c.id}=${c.name}`).join(", ") || "none"}`;
    let raw = await this.chat([{ role: "system", content: system }, { role: "user", content: user }]);
    let parsed = parseStoryPlan(raw);
    if (!parsed.ok) {
      raw = await this.chat([
        { role: "system", content: system },
        { role: "user", content: user },
        { role: "assistant", content: raw.slice(0, 4000) },
        { role: "user", content: `That was invalid (${parsed.error}). Reply again with only valid JSON.` },
      ]);
      parsed = parseStoryPlan(raw);
    }
    if (!parsed.ok) throw new ProviderError("openrouter", `The text model returned an invalid plan: ${parsed.error}`, 502, false, undefined, "Write the story manually or try again.");
    return parsed.plan;
  }
}
