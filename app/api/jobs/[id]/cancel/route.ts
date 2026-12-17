import { authed } from "@/lib/api";
import { ownedJob } from "@/lib/authz";
import { cancelJob } from "@/lib/services/jobs";

export const POST = authed<{ id: string }>(async (_req, { userId, params }) => {
  await ownedJob(userId, params.id);
  return await cancelJob(userId, params.id);
});
