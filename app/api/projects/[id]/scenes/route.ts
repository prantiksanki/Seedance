import { z } from "zod";
import { authed, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { ownedProject } from "@/lib/authz";

const schema = z.object({
  title: z.string().min(1).max(120),
  durationSec: z.number().int().min(1).max(60),
  narrationText: z.string().max(4000).default(""),
  visualPrompt: z.string().min(10).max(4000),
  negativePrompt: z.string().max(1000).optional(),
  cameraMovement: z.string().max(200).optional(),
  transition: z.enum(["cut", "dissolve", "fade", "wipe"]).default("dissolve"),
});

export const POST = authed<{ id: string }>(async (req, { userId, params }) => {
  await ownedProject(userId, params.id);
  const b = await parseBody(req, schema);
  const count = await db().scene.count({ where: { projectId: params.id } });
  if (count >= env().MAX_SCENES_PER_PROJECT) throw new AppError(`Maximum ${env().MAX_SCENES_PER_PROJECT} scenes per project.`, 400, "quota");
  const scene = await db().scene.create({ data: { ...b, projectId: params.id, position: count } });
  await db().project.update({ where: { id: params.id }, data: { planApproved: false } });
  return { scene };
});
