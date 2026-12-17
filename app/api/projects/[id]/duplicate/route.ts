import { authed } from "@/lib/api";
import { ownedProject } from "@/lib/authz";
import { duplicateProject } from "@/lib/services/projects";

export const POST = authed<{ id: string }>(async (_req, { userId, params }) => {
  await ownedProject(userId, params.id);
  return { project: await duplicateProject(userId, params.id) };
});
