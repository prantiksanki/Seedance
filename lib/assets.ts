import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { storage } from "@/lib/storage";
import type { AssetKind } from "@/lib/generated/prisma/client";

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "video/mp4": "mp4",
  "application/x-subrip": "srt",
  "text/plain": "srt",
};

export async function saveAsset(opts: {
  userId: string;
  projectId?: string | null;
  kind: AssetKind;
  name: string;
  mimeType: string;
  data: Uint8Array | Buffer;
  durationSec?: number;
}) {
  const ext = EXT[opts.mimeType] ?? "bin";
  const key = `u/${opts.userId}/${opts.kind}/${randomUUID()}.${ext}`;
  await storage().put(key, opts.data, opts.mimeType);
  return db().asset.create({
    data: {
      userId: opts.userId,
      projectId: opts.projectId ?? null,
      kind: opts.kind,
      name: opts.name,
      storageKey: key,
      mimeType: opts.mimeType,
      sizeBytes: opts.data.byteLength,
      durationSec: opts.durationSec,
    },
  });
}

export async function deleteAssets(assetIds: string[]) {
  const assets = await db().asset.findMany({ where: { id: { in: assetIds } } });
  for (const a of assets) await storage().delete(a.storageKey).catch(() => undefined);
  await db().asset.deleteMany({ where: { id: { in: assetIds } } });
}

/** Sniff the real file type from magic bytes; never trust the client-supplied MIME. */
export function sniffMime(b: Uint8Array): string | null {
  const h = (...n: number[]) => n.every((v, i) => b[i] === v);
  if (h(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (h(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (h(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45) return "image/webp";
  if (h(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x41) return "audio/wav";
  if (h(0x49, 0x44, 0x33) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return "audio/mpeg";
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return "video/mp4";
  return null;
}
