import { db } from "@/lib/db";
import { notFound } from "@/lib/errors";

/** Every lookup is scoped by the authenticated userId; an ID alone never grants access. 404 (not 403) avoids leaking existence. */
export async function ownedProject(userId: string, id: string) {
  const p = await db().project.findFirst({ where: { id, userId } });
  if (!p) throw notFound("Project");
  return p;
}

export async function ownedScene(userId: string, id: string) {
  const s = await db().scene.findFirst({ where: { id, project: { userId } }, include: { project: true } });
  if (!s) throw notFound("Scene");
  return s;
}

export async function ownedAsset(userId: string, id: string) {
  const a = await db().asset.findFirst({ where: { id, userId } });
  if (!a) throw notFound("Asset");
  return a;
}

export async function ownedJob(userId: string, id: string) {
  const j = await db().generationJob.findFirst({ where: { id, userId } });
  if (!j) throw notFound("Job");
  return j;
}
