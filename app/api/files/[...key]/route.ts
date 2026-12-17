import { Readable } from "node:stream";
import { stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { localStorageProvider, verifyLocal } from "@/lib/storage";

/** Serves local-storage objects via HMAC-signed, expiring URLs (the signature is the authorization). Supports Range for video seeking. */
export async function GET(req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const { key: parts } = await ctx.params;
  const key = parts.join("/");
  const url = new URL(req.url);
  const store = localStorageProvider();
  if (!store || !verifyLocal(key, Number(url.searchParams.get("e")), url.searchParams.get("s") ?? "")) {
    return NextResponse.json({ error: "Link expired or invalid." }, { status: 403 });
  }
  const asset = await db().asset.findUnique({ where: { storageKey: key } });
  if (!asset) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const file = await store.path(key);
  const size = (await stat(file)).size;
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
  const headers: Record<string, string> = {
    "Content-Type": asset.mimeType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=300",
    "Content-Disposition": `inline; filename="${asset.name.replace(/"/g, "")}"`,
    "X-Content-Type-Options": "nosniff",
  };
  if (url.searchParams.get("download")) headers["Content-Disposition"] = headers["Content-Disposition"].replace("inline", "attachment");
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(Readable.toWeb(store.stream(key, { start, end })) as ReadableStream, {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) },
    });
  }
  return new Response(Readable.toWeb(store.stream(key)) as ReadableStream, { headers: { ...headers, "Content-Length": String(size) } });
}
