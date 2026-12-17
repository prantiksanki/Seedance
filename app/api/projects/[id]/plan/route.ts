import { z } from "zod";
import { authed, parseBody } from "@/lib/api";
import { ownedProject } from "@/lib/authz";
import { buildPlan } from "@/lib/services/projects";
import { db } from "@/lib/db";

const schema = z.object({ storyText: z.string().max(50_000).optional(), approve: z.boolean().optional() });

/** POST {storyText?} rebuilds the scene plan (replaces scenes). POST {approve:true} approves the current plan. */
export const POST = authed<{ id: string }>(async (req, { userId, params }) => {
  await ownedProject(userId, params.id);
  const b = await parseBody(req, schema);
  if (b.approve) {
    const count = await db().scene.count({ where: { projectId: params.id } });
    if (!count) return Response.json({ error: "No scenes to approve." }, { status: 400 });
    await db().project.update({ where: { id: params.id }, data: { planApproved: true } });
    return { approved: true };
  }
  const plan = await buildPlan(userId, params.id, { storyText: b.storyText });
  return { plan };
});
