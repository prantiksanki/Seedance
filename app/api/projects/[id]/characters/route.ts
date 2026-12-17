import { authed, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { ownedProject } from "@/lib/authz";
import { characterSchema } from "@/lib/services/characters";
import { CHARACTER_PRESETS } from "@/lib/planning/templates";

export const POST = authed<{ id: string }>(async (req, { userId, params }) => {
  await ownedProject(userId, params.id);
  const { preset, ...b } = await parseBody(req, characterSchema);
  const base = preset ? CHARACTER_PRESETS[preset] : undefined;
  const character = await db().character.create({
    data: { projectId: params.id, name: b.name ?? base?.name ?? "Character", appearance: b.appearance ?? base?.appearance ?? "", ...b, ...(base ? { skinTone: b.skinTone ?? base.skinTone, clothing: b.clothing ?? base.clothing, hairstyle: b.hairstyle ?? base.hairstyle, attributes: b.attributes ?? base.attributes, palette: b.palette ?? base.palette } : {}) },
  });
  return { character };
});
