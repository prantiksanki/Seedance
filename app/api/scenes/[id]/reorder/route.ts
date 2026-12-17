import { z } from "zod";
import { authed, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { ownedScene } from "@/lib/authz";

export const POST = authed<{ id: string }>(async (req, { userId, params }) => {
  const scene = await ownedScene(userId, params.id);
  const { position } = await parseBody(req, z.object({ position: z.number().int().min(0) }));
  const all = await db().scene.findMany({ where: { projectId: scene.projectId }, orderBy: { position: "asc" }, select: { id: true } });
  const ids = all.map((s) => s.id).filter((id) => id !== scene.id);
  ids.splice(Math.min(position, ids.length), 0, scene.id);
  await db().$transaction(ids.map((id, i) => db().scene.update({ where: { id }, data: { position: i } })));
  return { order: ids };
});
