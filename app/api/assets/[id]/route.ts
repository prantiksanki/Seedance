import { authed } from "@/lib/api";
import { deleteAssets } from "@/lib/assets";
import { ownedAsset } from "@/lib/authz";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";

export const GET = authed<{ id: string }>(async (_req, { userId, params }) => {
  const { storageKey, ...a } = await ownedAsset(userId, params.id);
  return { asset: { ...a, url: await storage().signedUrl(storageKey) } };
});

export const DELETE = authed<{ id: string }>(async (_req, { userId, params }) => {
  await ownedAsset(userId, params.id);
  await deleteAssets([params.id]);
  // Detach dangling references so scenes don't point at deleted media.
  await db().scene.updateMany({ where: { clipAssetId: params.id, project: { userId } }, data: { clipAssetId: null, status: "pending" } });
  await db().scene.updateMany({ where: { narrationAssetId: params.id, project: { userId } }, data: { narrationAssetId: null, narrationDurationSec: null } });
  return { ok: true };
});
