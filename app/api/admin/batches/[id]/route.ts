import { eq, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { deleteBatch } from "@/lib/cleanup";
import { db, schema } from "@/lib/db";
import { MAX_TTL_S, MIN_TTL_S } from "@/lib/env";
import { logEvent } from "@/lib/events";
import { fail, ok, readJson, sameOrigin } from "@/lib/http";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";
const { batches } = schema;

type Ctx = { params: Promise<{ id: string }> };
const UUID = /^[0-9a-f-]{36}$/;

type Patch =
  | { action: "printed"; value: boolean }
  | { action: "timer"; seconds: number | null }; // null = back to the global default

export async function PATCH(req: Request, { params }: Ctx) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const u = await requireAdmin();
  if (u instanceof Response) return u;
  const { id } = await params;
  if (!UUID.test(id)) return fail("not_found", 404);
  const body = await readJson<Patch>(req);

  if (body?.action === "printed") {
    const [r] = await db()
      .update(batches)
      .set({ printedAt: body.value ? sql`now()` : null })
      .where(eq(batches.id, id))
      .returning({ code: batches.code });
    if (!r) return fail("not_found", 404);
    await logEvent(u.email, body.value ? "mark_printed" : "unmark_printed", r.code);
    return ok({ ok: true });
  }

  if (body?.action === "timer") {
    const custom = body.seconds;
    if (custom !== null && (!Number.isInteger(custom) || custom < MIN_TTL_S || custom > MAX_TTL_S)) {
      return fail("bad_request");
    }
    // Custom timers count from now; "default" counts from upload time.
    // Never past the 90-day R2 lifecycle rule, which counts from upload time.
    const expires =
      custom === null
        ? sql`${batches.readyAt} + make_interval(secs => ${(await getSettings()).defaultTtlS})`
        : sql`now() + make_interval(secs => ${custom})`;
    const [r] = await db()
      .update(batches)
      .set({
        ttlOverrideS: custom,
        expiresAt: sql`least(${expires}, ${batches.createdAt} + make_interval(secs => ${MAX_TTL_S - 3600}))`,
      })
      .where(eq(batches.id, id))
      .returning({ code: batches.code, expiresAt: batches.expiresAt });
    if (!r) return fail("not_found", 404);
    await logEvent(u.email, "set_timer", r.code, { seconds: custom });
    return ok({ expiresAt: r.expiresAt });
  }

  return fail("bad_request");
}

export async function DELETE(req: Request, { params }: Ctx) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const u = await requireAdmin();
  if (u instanceof Response) return u;
  const { id } = await params;
  if (!UUID.test(id)) return fail("not_found", 404);
  const [b] = await db().select({ code: batches.code }).from(batches).where(eq(batches.id, id));
  if (!b || !(await deleteBatch(id))) return fail("not_found", 404);
  await logEvent(u.email, "delete", b.code);
  return ok({ ok: true });
}
