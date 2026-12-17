import { authed } from "@/lib/api";
import { db } from "@/lib/db";
import { ownedScene } from "@/lib/authz";

/** Duplicates the scene's text/prompt. The copy has no clip (it must be generated, which is a separate paid action). */
export const POST = authed<{ id: string }>(async (_req, { userId, params }) => {
  const s = await ownedScene(userId, params.id);
  await db().scene.updateMany({ where: { projectId: s.projectId, position: { gt: s.position } }, data: { position: { increment: 1 } } });
  const copy = await db().scene.create({
    data: { projectId: s.projectId, position: s.position + 1, title: `${s.title} (copy)`, durationSec: s.durationSec, narrationText: s.narrationText, visualPrompt: s.visualPrompt, negativePrompt: s.negativePrompt, cameraMovement: s.cameraMovement, transition: s.transition, characterIds: s.characterIds, referenceAssetIds: s.referenceAssetIds },
  });
  await db().project.update({ where: { id: s.projectId }, data: { planApproved: false } });
  return { scene: copy };
});
