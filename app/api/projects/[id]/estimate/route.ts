import { authed } from "@/lib/api";
import { ownedProject } from "@/lib/authz";
import { estimate } from "@/lib/services/jobs";

export const GET = authed<{ id: string }>(async (_req, { userId, params }) => {
  await ownedProject(userId, params.id);
  return { estimate: await estimate(userId, params.id) };
});
