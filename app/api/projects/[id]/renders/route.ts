import { authed } from "@/lib/api";
import { db } from "@/lib/db";
import { ownedProject } from "@/lib/authz";
import { storage } from "@/lib/storage";

export const GET = authed<{ id: string }>(async (_req, { userId, params }) => {
  await ownedProject(userId, params.id);
  const renders = await db().render.findMany({ where: { projectId: params.id }, orderBy: { createdAt: "desc" } });
  const ids = renders.flatMap((r) => [r.videoAssetId, r.srtAssetId, r.thumbnailAssetId]).filter(Boolean) as string[];
  const assets = new Map((await db().asset.findMany({ where: { id: { in: ids }, userId } })).map((a) => [a.id, a]));
  const url = async (id: string | null) => (id && assets.get(id) ? storage().signedUrl(assets.get(id)!.storageKey) : null);
  return {
    renders: await Promise.all(renders.map(async (r) => ({ ...r, videoUrl: await url(r.videoAssetId), srtUrl: await url(r.srtAssetId), thumbnailUrl: await url(r.thumbnailAssetId) }))),
  };
});
