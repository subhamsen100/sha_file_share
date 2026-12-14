import "server-only";
import { and, desc, eq, ilike, or, sql } from "drizzle-orm";
import { db, schema } from "./db";

const { batches, files } = schema;

export type InboxRow = {
  id: string;
  code: string;
  customerName: string;
  note: string | null;
  createdAt: Date;
  expiresAt: Date | null;
  printedAt: Date | null;
  ttlOverrideS: number | null;
  fileCount: number;
  bytes: number;
};

/** Inbox and storage total in one round trip (grouped join, no per-batch queries). */
export async function inbox(q: string) {
  const term = q.trim().slice(0, 80);
  const filter = term
    ? or(ilike(batches.code, `${term.toUpperCase()}%`), ilike(batches.customerName, `%${term}%`))
    : undefined;

  const [rows, usage] = await db().batch([
    db()
      .select({
        id: batches.id,
        code: batches.code,
        customerName: batches.customerName,
        note: batches.note,
        createdAt: batches.createdAt,
        expiresAt: batches.expiresAt,
        printedAt: batches.printedAt,
        ttlOverrideS: batches.ttlOverrideS,
        fileCount: sql<number>`count(${files.id})::int`,
        bytes: sql<number>`coalesce(sum(${files.size}), 0)::bigint`,
      })
      .from(batches)
      .leftJoin(files, eq(files.batchId, batches.id))
      .where(and(eq(batches.status, "ready"), filter))
      .groupBy(batches.id)
      .orderBy(desc(batches.createdAt))
      .limit(200),
    db().select({ used: sql<number>`coalesce(sum(${files.size}), 0)::bigint` }).from(files),
  ]);
  return {
    rows: rows.map((r) => ({ ...r, bytes: Number(r.bytes) })) as InboxRow[],
    usedBytes: Number(usage[0]?.used ?? 0),
  };
}

/** Batch with its files in one query. */
export async function batchWithFiles(id: string) {
  const rows = await db()
    .select({ batch: batches, file: files })
    .from(batches)
    .leftJoin(files, eq(files.batchId, batches.id))
    .where(and(eq(batches.id, id), eq(batches.status, "ready")))
    .orderBy(files.originalName);
  if (!rows.length) return null;
  const { uploadSecretHash: _s, ipHash: _i, ...batch } = rows[0].batch;
  return { batch, files: rows.map((r) => r.file!).filter(Boolean) };
}
