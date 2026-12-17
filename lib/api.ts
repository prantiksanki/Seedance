import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { requireUser } from "@/lib/auth";
import { AppError, redact } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";

type Ctx<P> = { params: Promise<P> };

const MAX_BODY_BYTES = 1_000_000;

/** Wraps a handler: auth, rate limit, error redaction. Handlers receive the authenticated user id. */
export function authed<P = Record<string, string>>(
  handler: (req: Request, ctx: { userId: string; params: P }) => Promise<Response | object>,
  opts: { limit?: number } = {},
) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      const user = await requireUser();
      rateLimit(`u:${user.id}:${req.method}`, opts.limit ?? 120, 60_000);
      const out = await handler(req, { userId: user.id, params: await ctx.params });
      return out instanceof Response ? out : NextResponse.json(out);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof ZodError) {
    return NextResponse.json({ error: "Invalid request.", issues: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) }, { status: 400 });
  }
  if (e instanceof AppError) {
    return NextResponse.json({ error: redact(e.message), code: e.code, hint: e.hint }, { status: e.status });
  }
  if (e instanceof Error && /prerender/i.test(e.message)) throw e; // let Next treat this route as dynamic (build-time only)
  logger.error({ err: e instanceof Error ? redact(e.message) : "unknown" }, "unhandled api error");
  return NextResponse.json({ error: "Internal error." }, { status: 500 });
}

export async function parseBody<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY_BYTES) throw new AppError("Request too large.", 413, "too_large");
  const raw = await req.json().catch(() => {
    throw new AppError("Body must be valid JSON.");
  });
  return schema.parse(raw);
}
