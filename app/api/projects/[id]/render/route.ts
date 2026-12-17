import { authed } from "@/lib/api";
import { ownedProject } from "@/lib/authz";
import { startRender } from "@/lib/services/jobs";

export const POST = authed<{ id: string }>(async (_req, { userId, params }) => {
  await ownedProject(userId, params.id);
  return await startRender(userId, params.id);
}, { limit: 10 });
