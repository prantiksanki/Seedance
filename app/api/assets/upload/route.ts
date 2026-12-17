import { authed } from "@/lib/api";
import { saveAsset, sniffMime } from "@/lib/assets";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { ownedProject } from "@/lib/authz";
import { probe } from "@/lib/render/ffmpeg";
import { writeFile, rm, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { AssetKind } from "@/lib/generated/prisma/client";

const ALLOWED: Record<string, AssetKind[]> = {
  "image/png": ["reference_image", "character_reference"],
  "image/jpeg": ["reference_image", "character_reference"],
  "image/webp": ["reference_image", "character_reference"],
  "audio/wav": ["narration", "music"],
  "audio/mpeg": ["narration", "music"],
};

export const POST = authed(async (req, { userId }) => {
  const form = await req.formData();
  const file = form.get("file");
  const kind = String(form.get("kind") ?? "reference_image") as AssetKind;
  const projectId = form.get("projectId") ? String(form.get("projectId")) : null;
  if (!(file instanceof File)) throw new AppError("Attach a file in the 'file' field.");
  const max = env().MAX_UPLOAD_MB * 1024 * 1024;
  if (file.size > max) throw new AppError(`File exceeds ${env().MAX_UPLOAD_MB} MB.`, 413, "too_large");
  if (projectId) await ownedProject(userId, projectId);
  const data = new Uint8Array(await file.arrayBuffer());
  const mime = sniffMime(data); // client-declared type is ignored
  if (!mime || !ALLOWED[mime]) throw new AppError("Unsupported file. Allowed: PNG, JPEG, WebP images; WAV or MP3 audio.", 415, "bad_type");
  if (!ALLOWED[mime].includes(kind)) throw new AppError(`A ${mime} file cannot be stored as ${kind}.`, 400);

  let durationSec: number | undefined;
  if (mime.startsWith("audio/")) {
    const dir = await mkdtemp(path.join(tmpdir(), "bhakti-up-"));
    try {
      const f = path.join(dir, "a");
      await writeFile(f, data);
      durationSec = (await probe(f)).durationSec;
    } catch {
      throw new AppError("The audio file could not be read.", 400, "bad_audio");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  const safeName = file.name.replace(/[^\w.\- ]/g, "_").slice(0, 120) || "upload";
  const asset = await saveAsset({ userId, projectId, kind, name: safeName, mimeType: mime, data, durationSec });
  const { storageKey: _k, ...pub } = asset;
  return { asset: pub };
}, { limit: 30 });
