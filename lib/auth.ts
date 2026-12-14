import "server-only";
import { and, eq, gt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { TOTP, Secret } from "otpauth";
import { db, schema } from "./db";
import { fail, randomToken, sha256 } from "./http";

const { users, sessions } = schema;
const SESSION_S = 12 * 3600;
export const SESSION_COOKIE = process.env.NODE_ENV === "production" ? "__Host-sid" : "sid";

export type SessionUser = { id: string; email: string; role: "admin" | "staff" | "customer" };

export async function createSession(userId: string): Promise<void> {
  const token = randomToken();
  await db()
    .insert(sessions)
    .values({ id: sha256(token), userId, expiresAt: new Date(Date.now() + SESSION_S * 1000) });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_S,
  });
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db().delete(sessions).where(eq(sessions.id, sha256(token)));
  jar.delete(SESSION_COOKIE);
}

/** One query: session joined to its user. */
export async function currentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const [row] = await db()
    .select({ id: users.id, email: users.email, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, sql`now()`)));
  return row ?? null;
}

/** For API routes: the admin, or a 401 response to return. */
export async function requireAdmin(): Promise<SessionUser | Response> {
  const u = await currentUser();
  if (!u || u.role !== "admin") return fail("unauthorized", 401);
  return u;
}

/** Returns the accepted time step, or null. Callers store it to block replay. */
export function checkTotp(secretB32: string, token: string, lastStep: number | null): number | null {
  const totp = new TOTP({ secret: Secret.fromBase32(secretB32), algorithm: "SHA1", digits: 6, period: 30 });
  const delta = totp.validate({ token: token.replace(/\s/g, ""), window: 1 });
  if (delta === null) return null;
  const step = Math.floor(Date.now() / 30000) + delta;
  if (lastStep !== null && step <= lastStep) return null;
  return step;
}
