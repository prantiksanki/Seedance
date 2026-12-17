import { authed, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { createProject, createProjectSchema } from "@/lib/services/projects";

export const GET = authed(async (_req, { userId }) => {
  const projects = await db().project.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: { _count: { select: { scenes: true } }, renders: { where: { status: "completed" }, orderBy: { createdAt: "desc" }, take: 1, select: { thumbnailAssetId: true } } },
  });
  return { projects };
});

export const POST = authed(async (req, { userId }) => {
  const input = await parseBody(req, createProjectSchema);
  return { project: await createProject(userId, input) };
}, { limit: 30 });
