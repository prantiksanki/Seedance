import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../lib/generated/prisma/client";
import { CHARACTER_PRESETS, TEMPLATES } from "../lib/planning/templates";

/**
 * Creates a demo user (only if SEED_DEMO_PASSWORD is set) with unstarted sample projects.
 * Sample projects contain scripts and scene plans only. No clips, audio or "completed" jobs are fabricated.
 */
async function main() {
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password) {
    console.log("SEED_DEMO_PASSWORD not set; nothing seeded.");
    return;
  }
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  const email = (process.env.SEED_DEMO_EMAIL ?? "demo@bhaktimotion.local").toLowerCase();
  const user = await db.user.upsert({ where: { email }, update: {}, create: { email, name: "Demo", passwordHash: await bcrypt.hash(password, 12) } });

  for (const t of TEMPLATES) {
    const title = `[DEMO] ${t.title}`;
    if (await db.project.findFirst({ where: { userId: user.id, title } })) continue;
    const c = CHARACTER_PRESETS[t.deity];
    const lines = [`${t.topic}. This is a sample script. Edit it before generating.`, "The story begins in a peaceful, sacred place.", "A gentle turning point unfolds.", "The story closes with a blessing."];
    await db.project.create({
      data: {
        userId: user.id, title, topic: t.topic, targetDurationSec: 20, status: "draft", storyText: lines.join(" "), videoModel: null,
        settings: { narration: { mode: "sarvam", voice: "shubh", pace: 1 } },
        characters: { create: [{ name: c.name, appearance: c.appearance, skinTone: c.skinTone, clothing: c.clothing, hairstyle: c.hairstyle, attributes: c.attributes, palette: c.palette }] },
        scenes: { create: lines.map((l, i) => ({ position: i, title: `Scene ${i + 1}`, durationSec: 5, narrationText: l, visualPrompt: `Illustrate: ${l} Show ${c.name} in a single clear moment.` })) },
      },
    });
  }
  console.log(`Seeded demo projects for ${email}.`);
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
