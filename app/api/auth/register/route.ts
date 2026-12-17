import { NextResponse } from "next/server";
import { z } from "zod";
import { createSession, hashPassword } from "@/lib/auth";
import { errorResponse, parseBody } from "@/lib/api";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({ email: z.string().email().max(200), password: z.string().min(10).max(200), name: z.string().max(100).optional() });

export async function POST(req: Request) {
  try {
    rateLimit(`reg:${req.headers.get("x-forwarded-for") ?? "local"}`, 10, 3600_000);
    const b = await parseBody(req, schema);
    const email = b.email.toLowerCase();
    if (await db().user.findUnique({ where: { email } })) throw new AppError("An account with this email already exists.", 409, "exists");
    const user = await db().user.create({ data: { email, name: b.name, passwordHash: await hashPassword(b.password) } });
    await createSession(user.id);
    return NextResponse.json({ id: user.id, email: user.email });
  } catch (e) {
    return errorResponse(e);
  }
}
