import { z } from "zod";
import { authed, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { integrationStatus, env } from "@/lib/env";
import { parseSettings } from "@/lib/settings";
import type { Prisma } from "@/lib/generated/prisma/client";

const defaultsSchema = z.object({
  language: z.string().regex(/^[a-z]{2}-IN$/).default("hi-IN"),
  aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  resolution: z.enum(["480p", "720p", "1080p"]).default("720p"),
  voice: z.string().max(60).default("shubh"),
  videoModel: z.string().max(120).optional(),
});

export const GET = authed(async (_req, { userId }) => {
  const [row, user, usage] = await Promise.all([
    db().providerConfiguration.findUnique({ where: { userId_provider: { userId, provider: "defaults" } } }),
    db().user.findUniqueOrThrow({ where: { id: userId }, select: { email: true, name: true } }),
    db().usageRecord.groupBy({ by: ["provider", "kind"], where: { userId }, _sum: { units: true, cost: true }, _count: true }),
  ]);
  const e = env();
  return {
    profile: user,
    defaults: defaultsSchema.parse(row?.prefs ?? {}),
    // Booleans only: secret values never leave the server.
    integrations: integrationStatus(),
    limits: { maxProjectDurationSec: e.MAX_PROJECT_DURATION_SEC, maxScenes: e.MAX_SCENES_PER_PROJECT, sceneConcurrency: e.SCENE_CONCURRENCY, maxUploadMb: e.MAX_UPLOAD_MB, storage: e.STORAGE_DRIVER },
    usage: usage.map((u) => ({ provider: u.provider, kind: u.kind, count: u._count, units: u._sum.units ?? 0, costUsd: u._sum.cost })),
    defaultProjectSettings: parseSettings({}),
  };
});

export const PUT = authed(async (req, { userId }) => {
  const prefs = await parseBody(req, z.object({ defaults: defaultsSchema, name: z.string().max(100).optional() }));
  await db().providerConfiguration.upsert({
    where: { userId_provider: { userId, provider: "defaults" } },
    create: { userId, provider: "defaults", prefs: prefs.defaults as Prisma.InputJsonValue },
    update: { prefs: prefs.defaults as Prisma.InputJsonValue },
  });
  if (prefs.name !== undefined) await db().user.update({ where: { id: userId }, data: { name: prefs.name } });
  return { ok: true };
});
