import { z } from "zod";
import { authed, parseBody } from "@/lib/api";
import { ownedScene } from "@/lib/authz";
import { startSceneRegeneration } from "@/lib/services/jobs";

export const POST = authed<{ id: string }>(async (req, { userId, params }) => {
  await ownedScene(userId, params.id);
  await parseBody(req, z.object({ confirm: z.literal(true) }));
  return { job: await startSceneRegeneration(userId, params.id) };
}, { limit: 10 });
