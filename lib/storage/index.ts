import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { createReadStream } from "node:fs";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "@/lib/env";

export interface StorageProvider {
  put(key: string, data: Uint8Array | Buffer, mimeType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  /** Short-lived URL a browser can fetch directly. */
  signedUrl(key: string, ttlSec?: number): Promise<string>;
}

function safeKey(key: string) {
  if (!/^[A-Za-z0-9/_\-.]+$/.test(key) || key.includes("..") || key.startsWith("/")) throw new Error("Invalid storage key");
  return key;
}

export function signLocal(key: string, expires: number) {
  return createHmac("sha256", env().URL_SIGNING_SECRET).update(`${key}:${expires}`).digest("hex");
}

export function verifyLocal(key: string, expires: number, sig: string) {
  if (!Number.isFinite(expires) || expires < Date.now() / 1000) return false;
  const a = Buffer.from(signLocal(key, expires));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

class LocalStorage implements StorageProvider {
  private file(key: string) {
    const root = path.resolve(env().STORAGE_LOCAL_DIR);
    const full = path.resolve(root, safeKey(key));
    if (!full.startsWith(root + path.sep)) throw new Error("Invalid storage key");
    return full;
  }
  async put(key: string, data: Uint8Array | Buffer) {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, data);
  }
  get(key: string) {
    return readFile(this.file(key));
  }
  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }
  async signedUrl(key: string, ttlSec = 600) {
    const expires = Math.floor(Date.now() / 1000) + ttlSec;
    return `/api/files/${key}?e=${expires}&s=${signLocal(key, expires)}`;
  }
  async size(key: string) {
    return (await stat(this.file(key))).size;
  }
  stream(key: string, range?: { start: number; end: number }) {
    return createReadStream(this.file(key), range);
  }
  async path(key: string) {
    return this.file(key);
  }
}

class S3Storage implements StorageProvider {
  private client = new S3Client({
    region: env().STORAGE_REGION,
    endpoint: env().STORAGE_ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId: env().STORAGE_ACCESS_KEY_ID ?? "", secretAccessKey: env().STORAGE_SECRET_ACCESS_KEY ?? "" },
  });
  private bucket = env().STORAGE_BUCKET ?? "";
  async put(key: string, data: Uint8Array | Buffer, mimeType: string) {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: safeKey(key), Body: data, ContentType: mimeType }));
  }
  async get(key: string) {
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  async delete(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }));
  }
  signedUrl(key: string, ttlSec = 600) {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }), { expiresIn: ttlSec });
  }
}

let instance: StorageProvider | null = null;
export function storage(): StorageProvider {
  if (!instance) instance = env().STORAGE_DRIVER === "s3" ? new S3Storage() : new LocalStorage();
  return instance;
}
export const localStorageProvider = () => (storage() instanceof LocalStorage ? (storage() as LocalStorage) : null);
