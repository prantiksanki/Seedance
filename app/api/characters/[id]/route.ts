import { authed, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { characterSchema } from "@/lib/services/characters";

async function owned(userId: string, id: string) {
  const c = await db().character.findFirst({ where: { id, project: { userId } } });
  if (!c) throw notFound("Character");
  return c;
}

export const PATCH = authed<{ id: string }>(async (req, { userId, params }) => {
  await owned(userId, params.id);
  const { preset: _p, ...b } = await parseBody(req, characterSchema);
  return { character: await db().character.update({ where: { id: params.id }, data: b }) };
});

export const DELETE = authed<{ id: string }>(async (_req, { userId, params }) => {
  await owned(userId, params.id);
  await db().character.delete({ where: { id: params.id } });
  return { ok: true };
});
