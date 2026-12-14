/** "3h 20m", "2d 4h", "expired". */
export function timeLeft(until: Date | string | null, now = Date.now()): string {
  if (!until) return "–";
  const s = Math.floor((new Date(until).getTime() - now) / 1000);
  if (s <= 0) return "expired";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${Math.max(m, 1)}m`;
}

export function fmtDate(d: Date | string | null): string {
  if (!d) return "–";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(d));
}

export const TIMER_PRESETS: { label: string; s: number }[] = [
  { label: "1 h", s: 3600 },
  { label: "6 h", s: 6 * 3600 },
  { label: "24 h", s: 86400 },
  { label: "7 d", s: 7 * 86400 },
  { label: "30 d", s: 30 * 86400 },
];
