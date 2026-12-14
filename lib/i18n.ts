// Language helpers safe for client bundles. Strings live in dicts.ts (server only).
import type { Dict } from "./dicts";
export type { Dict };

export const LANGS = ["en", "bn", "hi"] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_LABEL: Record<Lang, string> = { en: "English", bn: "বাংলা", hi: "हिन्दी" };
export const LOCALE: Record<Lang, string> = { en: "en-IN", bn: "bn-IN", hi: "hi-IN" };

export function t(d: Dict, key: keyof Dict | string, vars: Record<string, string | number> = {}): string {
  const s = (d as Record<string, string>)[key] ?? d.server_error;
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? ""));
}

/** "24 hours", "7 days" in the given language. */
export function formatDuration(seconds: number, lang: Lang): string {
  const fmt = (n: number, unit: "hour" | "day") =>
    new Intl.NumberFormat(LOCALE[lang], { style: "unit", unit, unitDisplay: "long" }).format(n);
  return seconds % 86400 === 0 && seconds >= 2 * 86400
    ? fmt(seconds / 86400, "day")
    : fmt(Math.round(seconds / 3600), "hour");
}
