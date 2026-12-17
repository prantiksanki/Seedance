export interface CharacterLike {
  id: string;
  name: string;
  appearance: string;
  skinTone?: string | null;
  clothing?: string | null;
  hairstyle?: string | null;
  attributes?: string | null;
  palette?: string | null;
  consistency?: string | null;
}

export const STYLE_PRESETS: Record<string, string> = {
  "2d-devotional": "expressive 2D animation, clean outlines, vibrant colors, mythological costumes, emotionally expressive faces, stylized environments, family-friendly devotional atmosphere",
  "watercolor": "soft watercolor storybook animation, gentle textures, warm palette, reverent mood",
  "temple-mural": "animated Pattachitra / temple-mural inspired art, bold borders, rich folk-art colors",
  "3d-cartoon": "polished 3D cartoon animation for children, soft lighting, friendly expressions",
  "cinematic": "cinematic stylized animation, painterly lighting, epic scale, respectful depiction",
};

export function describeCharacter(c: CharacterLike): string {
  return [c.name + ":", c.appearance, c.skinTone && `skin: ${c.skinTone}`, c.hairstyle && `hair: ${c.hairstyle}`, c.clothing && `clothing: ${c.clothing}`, c.attributes && `attributes: ${c.attributes}`, c.palette && `palette: ${c.palette}`, c.consistency]
    .filter(Boolean)
    .join(" ");
}

/** Compose the full scene prompt: action + camera + characters + style guide + continuity. No on-screen text. */
export function buildScenePrompt(opts: {
  visualPrompt: string;
  cameraMovement?: string | null;
  characters: CharacterLike[];
  style: string;
  negativePrompt?: string | null;
}): string {
  const parts = [
    opts.visualPrompt.trim(),
    opts.cameraMovement && `Camera: ${opts.cameraMovement}.`,
    opts.characters.length && `Characters (keep identical across scenes): ${opts.characters.map(describeCharacter).join(" | ")}`,
    `Style: ${STYLE_PRESETS[opts.style] ?? opts.style}.`,
    "Single clear action, respectful depiction of sacred figures, no text, captions or watermarks in the frame.",
    opts.negativePrompt && `Avoid: ${opts.negativePrompt}.`,
  ];
  return parts.filter(Boolean).join(" ");
}
