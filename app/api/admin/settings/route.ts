import { and, isNull, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { MAX_TTL_S, MIN_TTL_S } from "@/lib/env";
import { logEvent } from "@/lib/events";
import { fail, ok, readJson, sameOrigin } from "@/lib/http";
import { getSettings, saveSettings, type Settings } from "@/lib/settings";

export const runtime = "nodejs";
const { batches } = schema;

const RANGES: Record<keyof Settings, [number, number]> = {
  defaultTtlS: [MIN_TTL_S, MAX_TTL_S],
  maxFileMb: [1, 500],
  maxFiles: [1, 50],
  maxBatchMb: [1, 2000],
};

export async function GET() {
  const u = await requireAdmin();
  if (u instanceof Response) return u;
  return ok(await getSettings());
}

export async function PUT(req: Request) {
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const u = await requireAdmin();
  if (u instanceof Response) return u;
  const body = await readJson<Partial<Settings> & { applyToExisting?: boolean }>(req);
  if (!body) return fail("bad_request");

  const next = {} as Settings;
  for (const [k, [min, max]] of Object.entries(RANGES) as [keyof Settings, [number, number]][]) {
    const v = body[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) {
      return fail("bad_request", 400, { field: k });
    }
    next[k] = v;
  }
  await saveSettings(next);

  let updated = 0;
  if (body.applyToExisting) {
    const r = await db()
      .update(batches)
      .set({ expiresAt: sql`${batches.readyAt} + make_interval(secs => ${next.defaultTtlS})` })
      .where(and(eq(batches.status, "ready"), isNull(batches.ttlOverrideS)))
      .returning({ id: batches.id });
    updated = r.length;
  }
  await logEvent(u.email, "settings", undefined, { ...next, applied: updated });
  // The public page shows the limits and retention; refresh its static copies.
  revalidatePath("/[lang]", "page");
  return ok({ settings: next, updated });
}
