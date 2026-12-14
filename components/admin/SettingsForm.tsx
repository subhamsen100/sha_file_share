"use client";

import { useState } from "react";

type S = { defaultTtlS: number; maxFileMb: number; maxFiles: number; maxBatchMb: number };
const TTL_OPTIONS: [string, number][] = [
  ["1 hour", 3600], ["6 hours", 21600], ["12 hours", 43200], ["24 hours", 86400], ["2 days", 172800],
  ["3 days", 259200], ["7 days", 604800], ["14 days", 1209600], ["30 days", 2592000], ["90 days", 7776000],
];

export default function SettingsForm({ initial }: { initial: S }) {
  const [s, setS] = useState(initial);
  const [apply, setApply] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const num = (k: keyof S) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setS({ ...s, [k]: Number(e.target.value) });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg("");
    const res = await fetch("/api/admin/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...s, applyToExisting: apply }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? `Saved.${apply ? ` ${j.updated} existing job(s) updated.` : ""}` : `Error: ${j.field ?? j.error}`);
  }

  const field = "mt-1 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2";
  const ttlKnown = TTL_OPTIONS.some(([, v]) => v === s.defaultTtlS);
  return (
    <form onSubmit={save} className="max-w-lg space-y-5">
      <h1 className="text-lg font-semibold">Settings</h1>

      <fieldset className="space-y-2 rounded-xl border border-neutral-200 bg-white p-4">
        <legend className="px-1 font-medium">Default auto-delete timer</legend>
        <select value={s.defaultTtlS} onChange={num("defaultTtlS")} className={field}>
          {!ttlKnown && <option value={s.defaultTtlS}>{Math.round(s.defaultTtlS / 3600)} hours</option>}
          {TTL_OPTIONS.map(([l, v]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" checked={apply} onChange={(e) => setApply(e.target.checked)} className="mt-1" />
          <span>Also apply to existing jobs without a custom timer (counted from their upload time, so some may be deleted at the next cleanup).</span>
        </label>
      </fieldset>

      <fieldset className="grid grid-cols-3 gap-3 rounded-xl border border-neutral-200 bg-white p-4">
        <legend className="px-1 font-medium">Upload limits</legend>
        <label className="text-sm">Max file size (MB)
          <input type="number" min={1} max={500} value={s.maxFileMb} onChange={num("maxFileMb")} className={field} />
        </label>
        <label className="text-sm">Max files per send
          <input type="number" min={1} max={50} value={s.maxFiles} onChange={num("maxFiles")} className={field} />
        </label>
        <label className="text-sm">Max total per send (MB)
          <input type="number" min={1} max={2000} value={s.maxBatchMb} onChange={num("maxBatchMb")} className={field} />
        </label>
      </fieldset>

      <div className="flex items-center gap-3">
        <button disabled={busy} className="rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white disabled:opacity-50">
          {busy ? "Saving…" : "Save"}
        </button>
        {msg && <span className="text-sm text-neutral-700">{msg}</span>}
      </div>
      <p className="text-xs text-neutral-500">The public page shows the new limits and timer straight away.</p>
    </form>
  );
}
