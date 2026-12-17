import { AppError } from "@/lib/errors";

const buckets = new Map<string, { count: number; reset: number }>();

/** In-process fixed-window limiter. For multi-instance deployments swap in a Redis-backed implementation. */
export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return;
  }
  if (++b.count > limit) throw new AppError("Too many requests. Please slow down.", 429, "rate_limited");
}
