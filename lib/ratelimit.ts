import "server-only";
import { sql } from "drizzle-orm";
import { db } from "./db";

/** Fixed-window counter in Postgres. Returns true while the caller is under the limit. */
export async function underLimit(key: string, limit: number, windowS: number): Promise<boolean> {
  const rows = await db().execute<{ count: number }>(sql`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowS})
                   then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowS})
                   then now() else rate_limits.window_start end
    returning count`);
  return Number(rows.rows[0]?.count ?? 0) <= limit;
}
