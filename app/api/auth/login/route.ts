import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, verifyPassword } from "@/lib/auth";
import { errorResponse, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({ email: z.string().email(), password: z.string().min(1).max(200) });

export async function POST(req: Request) {
  try {
    const b = await parseBody(req, schema);
    const email = b.email.toLowerCase();
    rateLimit(`login:${email}`, 8, 15 * 60_000);
    const user = await db().user.findUnique({ where: { email } });
    // Same message for unknown user / wrong password.
    if (!user || !(await verifyPassword(b.password, user.passwordHash))) throw new AppError("Invalid email or password.", 401, "bad_credentials");
    await createSession(user.id);
    return NextResponse.json({ id: user.id, email: user.email });
  } catch (e) {
    return errorResponse(e);
  }
}
