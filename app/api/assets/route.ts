import { z } from "zod";
import { authed } from "@/lib/api";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import type { AssetKind } from "@/lib/generated/prisma/client";

const KINDS = ["reference_image", "character_reference", "scene_clip", "narration", "music", "export", "thumbnail", "subtitle"] as const;
const query = z.object({ q: z.string().max(100).optional(), kind: z.enum(KINDS).optional(), projectId: z.string().optional() });

export const GET = authed(async (req, { userId }) => {
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const f = query.parse(sp);
  const assets = await db().asset.findMany({
    where: { userId, ...(f.kind ? { kind: f.kind as AssetKind } : {}), ...(f.projectId ? { projectId: f.projectId } : {}), ...(f.q ? { name: { contains: f.q, mode: "insensitive" } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { project: { select: { id: true, title: true } } },
  });
  // storageKey stays server-side; clients only receive short-lived signed URLs.
  return { assets: await Promise.all(assets.map(async ({ storageKey, ...a }) => ({ ...a, url: await storage().signedUrl(storageKey) }))) };
});
