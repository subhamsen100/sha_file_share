import { eq, sql } from "drizzle-orm";
import { checkTotp, createSession } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { clientIp, fail, ipHash, ok, readJson, sameOrigin } from "@/lib/http";
import { verifyPassword } from "@/lib/password";
import { underLimit } from "@/lib/ratelimit";

export const runtime = "nodejs";

const { users } = schema;
const MAX_FAILS = 5;
const LOCK_S = 15 * 60;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  if (!(await underLimit(`login:${ipHash(clientIp(req))}`, 20, 900))) return fail("rate_limited", 429);

  const body = await readJson<{ email?: unknown; password?: unknown; totp?: unknown }>(req);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const totp = typeof body?.totp === "string" ? body.totp : "";
  if (!email || !password || !totp) return fail("invalid_credentials", 401);

  const [u] = await db().select().from(users).where(eq(users.email, email));
  if (!u || u.role !== "admin") {
    await verifyPassword(password, "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==");
    return fail("invalid_credentials", 401);
  }
  if (u.lockedUntil && u.lockedUntil > new Date()) return fail("locked", 423);

  const pwOk = await verifyPassword(password, u.passwordHash);
  const step = pwOk && u.totpSecret ? checkTotp(u.totpSecret, totp, u.totpLastStep) : null;

  if (step === null) {
    const fails = u.failedLogins + 1;
    await db()
      .update(users)
      .set(
        fails >= MAX_FAILS
          ? { failedLogins: 0, lockedUntil: sql`now() + make_interval(secs => ${LOCK_S})` }
          : { failedLogins: fails },
      )
      .where(eq(users.id, u.id));
    await logEvent(email, "login_failed");
    return fail(fails >= MAX_FAILS ? "locked" : "invalid_credentials", fails >= MAX_FAILS ? 423 : 401);
  }

  await db()
    .update(users)
    .set({ failedLogins: 0, lockedUntil: null, totpLastStep: step })
    .where(eq(users.id, u.id));
  await createSession(u.id);
  await logEvent(email, "login");
  return ok({ ok: true });
}
