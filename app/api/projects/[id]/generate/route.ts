import { z } from "zod";
import { authed, parseBody } from "@/lib/api";
import { ownedProject } from "@/lib/authz";
import { startGenerate } from "@/lib/services/jobs";

// The client must explicitly confirm after seeing the estimate; generation costs real money.
const schema = z.object({ confirm: z.literal(true) });

export const POST = authed<{ id: string }>(async (req, { userId, params }) => {
  await ownedProject(userId, params.id);
  await parseBody(req, schema);
  return { job: await startGenerate(userId, params.id) };
}, { limit: 10 });
