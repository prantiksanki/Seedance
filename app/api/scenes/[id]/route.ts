import { z } from "zod";
import { authed, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { ownedScene } from "@/lib/authz";
import { deleteAssets } from "@/lib/assets";

const schema = z.object({
  title: z.string().min(1).max(120).optional(),
  durationSec: z.number().int().min(1).max(60).optional(),
  narrationText: z.string().max(4000).optional(),
  visualPrompt: z.string().min(10).max(4000).optional(),
  negativePrompt: z.string().max(1000).nullish(),
  cameraMovement: z.string().max(200).nullish(),
  transition: z.enum(["cut", "dissolve", "fade", "wipe"]).optional(),
  characterIds: z.array(z.string()).optional(),
  referenceAssetIds: z.array(z.string()).max(8).optional(),
});

export const PATCH = authed<{ id: string }>(async (req, { userId, params }) => {
  const scene = await ownedScene(userId, params.id);
  const b = await parseBody(req, schema);
  const data: Record<string, unknown> = { ...b };
  // Edited narration invalidates the synthesized audio; edited duration/prompt invalidates the approved plan.
  if (b.narrationText !== undefined && b.narrationText !== scene.narrationText) {
    data.narrationAssetId = null;
    data.narrationDurationSec = null;
    if (scene.narrationAssetId) await deleteAssets([scene.narrationAssetId]);
  }
  const updated = await db().scene.update({ where: { id: params.id }, data });
  if (b.durationSec !== undefined || b.visualPrompt !== undefined) await db().project.update({ where: { id: scene.projectId }, data: { planApproved: false } });
  return { scene: updated };
});

export const DELETE = authed<{ id: string }>(async (_req, { userId, params }) => {
  const scene = await ownedScene(userId, params.id);
  const ids = [scene.clipAssetId, scene.narrationAssetId].filter(Boolean) as string[];
  await db().$transaction([
    db().scene.delete({ where: { id: params.id } }),
    db().scene.updateMany({ where: { projectId: scene.projectId, position: { gt: scene.position } }, data: { position: { decrement: 1 } } }),
    db().project.update({ where: { id: scene.projectId }, data: { planApproved: false } }),
  ]);
  if (ids.length) await deleteAssets(ids);
  return { ok: true };
});
