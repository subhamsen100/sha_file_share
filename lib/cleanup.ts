import "server-only";
import { eq, inArray, lt, sql } from "drizzle-orm";
import { db, schema } from "./db";
import { PENDING_TIMEOUT_S } from "./env";
import { logEvent } from "./events";
import { deleteKeys, deletePrefix } from "./r2";

const { batches, files, sessions, rateLimits } = schema;

/**
 * Deletes expired batches and abandoned pending ones: R2 objects first, then rows
 * (files cascade, which removes the customer's name too). If the row delete fails,
 * the next run deletes the same keys again, which R2 treats as success.
 */
export async function purgeExpired(): Promise<{ batches: number; objects: number }> {
  let totalBatches = 0;
  let totalObjects = 0;
  for (let round = 0; round < 10; round++) {
    const victims = await db()
      .select({ id: batches.id })
      .from(batches)
      .where(
        sql`(${batches.status} = 'ready' and ${batches.expiresAt} < now())
         or (${batches.status} = 'pending' and ${batches.createdAt} < now() - make_interval(secs => ${PENDING_TIMEOUT_S}))`,
      )
      .limit(500);
    if (!victims.length) break;
    const ids = victims.map((v) => v.id);
    const keys = await db()
      .select({ key: files.r2Key })
      .from(files)
      .where(inArray(files.batchId, ids));
    await deleteKeys(keys.map((k) => k.key));
    await db().delete(batches).where(inArray(batches.id, ids));
    totalBatches += ids.length;
    totalObjects += keys.length;
    if (victims.length < 500) break;
  }

  await db().batch([
    db().delete(sessions).where(lt(sessions.expiresAt, sql`now()`)),
    db().delete(rateLimits).where(lt(rateLimits.windowStart, sql`now() - interval '1 day'`)),
  ]);

  if (totalBatches) {
    await logEvent("system", "expire", undefined, { batches: totalBatches, objects: totalObjects });
  }
  return { batches: totalBatches, objects: totalObjects };
}

/**
 * Runs purgeExpired at most once per `everyS` across all instances. The settings row
 * is claimed atomically, so concurrent callers do not both run it.
 */
export async function maybePurge(everyS = 300): Promise<void> {
  const now = Date.now();
  const claimed = await db().execute(sql`
    insert into settings (key, value) values ('last_purge_ms', ${JSON.stringify(now)}::jsonb)
    on conflict (key) do update set value = excluded.value
    where (settings.value #>> '{}')::bigint < ${now - everyS * 1000}
    returning key`);
  if (claimed.rows.length) {
    try {
      await purgeExpired();
    } catch (e) {
      console.error("lazy purge failed", e);
    }
  }
}

/** Admin "delete now": every object under the batch prefix, then the rows. */
export async function deleteBatch(id: string): Promise<boolean> {
  const [b] = await db().select({ id: batches.id }).from(batches).where(eq(batches.id, id));
  if (!b) return false;
  await deletePrefix(`b/${id}/`);
  await db().delete(batches).where(eq(batches.id, id));
  return true;
}
