import "server-only";
import { db, schema } from "./db";

export async function logEvent(actor: string, action: string, target?: string, detail?: unknown) {
  await db().insert(schema.events).values({ actor, action, target, detail: detail ?? null });
}
