import { authed, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { ownedProject } from "@/lib/authz";
import { storage } from "@/lib/storage";
import { deleteProject, updateProjectSchema, assertWithinQuota } from "@/lib/services/projects";
import type { Prisma } from "@/lib/generated/prisma/client";

type P = { id: string };

export const GET = authed<P>(async (_req, { userId, params }) => {
  await ownedProject(userId, params.id);
  const project = await db().project.findFirstOrThrow({
    where: { id: params.id, userId },
    include: {
      characters: true,
      scenes: { orderBy: { position: "asc" }, include: { generations: { orderBy: { attempt: "desc" }, take: 5 } } },
      jobs: { orderBy: { createdAt: "desc" }, take: 20 },
      renders: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  const ids = project.scenes.flatMap((s) => [s.clipAssetId, s.narrationAssetId]).filter(Boolean) as string[];
  const assets = new Map((await db().asset.findMany({ where: { id: { in: ids }, userId } })).map((a) => [a.id, a]));
  const sign = async (id: string | null) => (id && assets.get(id) ? storage().signedUrl(assets.get(id)!.storageKey) : null);
  const scenes = await Promise.all(project.scenes.map(async (s) => ({ ...s, clipUrl: await sign(s.clipAssetId), narrationUrl: await sign(s.narrationAssetId) })));
  return { project: { ...project, scenes } };
});

export const PATCH = authed<P>(async (req, { userId, params }) => {
  await ownedProject(userId, params.id);
  const { deities: _d, settings, ...data } = await parseBody(req, updateProjectSchema);
  if (data.targetDurationSec) assertWithinQuota(data.targetDurationSec);
  const project = await db().project.update({
    where: { id: params.id },
    data: { ...data, ...(settings ? { settings: settings as Prisma.InputJsonValue } : {}) },
  });
  return { project };
});

export const DELETE = authed<P>(async (_req, { userId, params }) => {
  await ownedProject(userId, params.id);
  await deleteProject(userId, params.id);
  return { ok: true };
});
