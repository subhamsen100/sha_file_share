import "server-only";
import { inArray, sql } from "drizzle-orm";
import { db, schema } from "./db";

export type Settings = {
  defaultTtlS: number;
  maxFileMb: number;
  maxFiles: number;
  maxBatchMb: number;
};

export const DEFAULT_SETTINGS: Settings = {
  defaultTtlS: 24 * 3600,
  maxFileMb: 50,
  maxFiles: 15,
  maxBatchMb: 200,
};

const KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[];

export async function getSettings(): Promise<Settings> {
  const rows = await db()
    .select()
    .from(schema.settings)
    .where(inArray(schema.settings.key, KEYS));
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (typeof r.value === "number") out[r.key as keyof Settings] = r.value;
  }
  return out;
}

/** For static pages: falls back to defaults when the DB is unreachable (e.g. at build). */
export async function getSettingsSafe(): Promise<Settings> {
  try {
    return await getSettings();
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  await db()
    .insert(schema.settings)
    .values(KEYS.map((key) => ({ key, value: s[key] })))
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: sql`excluded.value` } });
}
