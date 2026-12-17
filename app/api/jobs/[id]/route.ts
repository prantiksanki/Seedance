import { authed } from "@/lib/api";
import { db } from "@/lib/db";
import { ownedJob } from "@/lib/authz";
import { progressOf } from "@/lib/jobs/state-machine";

export const GET = authed<{ id: string }>(async (_req, { userId, params }) => {
  const job = await ownedJob(userId, params.id);
  const scenes = await db().scene.findMany({ where: { projectId: job.projectId }, orderBy: { position: "asc" }, select: { id: true, position: true, status: true } });
  // Progress is completed units / total units only; null when the job has nothing measurable.
  return { job: { ...job, progress: progressOf(job.doneUnits, job.totalUnits) }, scenes };
});
