import { authed } from "@/lib/api";
import { db } from "@/lib/db";
import { progressOf, type JobStateName } from "@/lib/jobs/state-machine";

export const GET = authed(async (_req, { userId }) => {
  const jobs = await db().generationJob.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50, include: { project: { select: { id: true, title: true } } } });
  return { jobs: jobs.map((j) => ({ ...j, progress: progressOf(j.doneUnits, j.totalUnits), state: j.state as JobStateName })) };
});
