import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { integrationStatus } from "@/lib/env";
import { redis } from "@/lib/jobs/queues";

/** Liveness/readiness for load balancers. Exposes only booleans, never configuration values. */
export async function GET() {
  const status = integrationStatus();
  let database = false;
  let queue = false;
  try {
    await db().$queryRaw`SELECT 1`;
    database = true;
  } catch {
    /* reported below */
  }
  try {
    queue = (await redis().ping()) === "PONG";
  } catch {
    /* reported below */
  }
  const ok = database && queue;
  return NextResponse.json({ ok, database, queue, integrations: { openrouter: status.openrouter, sarvam: status.sarvam, textModel: status.textModel } }, { status: ok ? 200 : 503 });
}
