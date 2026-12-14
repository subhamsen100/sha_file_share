import { after } from "next/server";
import { eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { MAX_TTL_S } from "@/lib/env";
import { matchesSignature, SNIFF_BYTES } from "@/lib/filetypes";
import { fail, ok, readJson, safeEqual, sha256 } from "@/lib/http";
import { notifyUpload } from "@/lib/notify";
import { deleteKeys, headSize, readHead } from "@/lib/r2";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";

const { batches, files } = schema;
type Reason = "missing" | "size_mismatch" | "type_mismatch";

export async function POST(req: Request) {
  const body = await readJson<{ batchId?: unknown; secret?: unknown }>(req);
  const batchId = typeof body?.batchId === "string" ? body.batchId : "";
  const secret = typeof body?.secret === "string" ? body.secret : "";
  if (!/^[0-9a-f-]{36}$/.test(batchId) || !secret) return fail("bad_request");

  // One query: batch with its files.
  const rows = await db()
    .select({ batch: batches, file: files })
    .from(batches)
    .leftJoin(files, eq(files.batchId, batches.id))
    .where(eq(batches.id, batchId));
  const batch = rows[0]?.batch;
  if (!batch || !safeEqual(sha256(secret), batch.uploadSecretHash)) return fail("not_found", 404);

  // Repeated call (e.g. client retry after a network drop): answer the same way.
  if (batch.status === "ready") {
    return ok({ code: batch.code, expiresAt: batch.expiresAt, accepted: rows.filter((r) => r.file).length, rejected: [] });
  }

  const list = rows.map((r) => r.file!).filter(Boolean);
  const results = await mapLimit(list, 6, async (f) => {
    const size = await headSize(f.r2Key);
    if (size === null) return { f, reason: "missing" as Reason };
    if (size !== f.size) return { f, reason: "size_mismatch" as Reason };
    const head = await readHead(f.r2Key, Math.min(SNIFF_BYTES, size));
    if (!matchesSignature(f.ext, head)) return { f, reason: "type_mismatch" as Reason };
    return { f, reason: null };
  });

  const accepted = results.filter((r) => !r.reason).map((r) => r.f);
  const rejected = results.filter((r) => r.reason);
  if (rejected.length) await deleteKeys(rejected.map((r) => r.f.r2Key));
  const rejectedOut = rejected.map((r) => ({ name: r.f.originalName, reason: r.reason }));

  if (!accepted.length) {
    await db().delete(batches).where(eq(batches.id, batchId));
    return fail("no_valid_files", 422, { rejected: rejectedOut });
  }

  const s = await getSettings();
  const ttl = Math.min(s.defaultTtlS, MAX_TTL_S);
  const markReady = db()
    .update(files)
    .set({ status: "ready" })
    .where(inArray(files.id, accepted.map((f) => f.id)));
  const markBatch = db()
    .update(batches)
    .set({
      status: "ready",
      readyAt: sql`now()`,
      expiresAt: sql`now() + make_interval(secs => ${ttl})`,
    })
    .where(eq(batches.id, batchId))
    .returning({ expiresAt: batches.expiresAt });
  const res = rejected.length
    ? await db().batch([
        db().delete(files).where(inArray(files.id, rejected.map((r) => r.f.id))),
        markReady,
        markBatch,
      ])
    : await db().batch([markReady, markBatch]);
  const updated = res[res.length - 1] as { expiresAt: Date | null }[];

  const bytes = accepted.reduce((n, f) => n + f.size, 0);
  after(() =>
    notifyUpload({ id: batchId, code: batch.code, name: batch.customerName, files: accepted.length, bytes }),
  );

  return ok({
    code: batch.code,
    expiresAt: updated[0]?.expiresAt,
    accepted: accepted.length,
    rejected: rejectedOut,
  });
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}
