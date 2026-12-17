import { authed } from "@/lib/api";
import { ownedJob } from "@/lib/authz";
import { retryJob } from "@/lib/services/jobs";

export const POST = authed<{ id: string }>(async (_req, { userId, params }) => {
  await ownedJob(userId, params.id);
  return { job: await retryJob(userId, params.id) };
}, { limit: 10 });
