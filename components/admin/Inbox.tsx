"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { InboxRow } from "@/lib/admin-queries";
import { formatBytes } from "@/lib/text";
import { fmtDate, timeLeft } from "@/lib/time";
import StorageMeter from "./StorageMeter";

type Data = { rows: InboxRow[]; usedBytes: number };

export default function Inbox({ initial }: { initial: Data }) {
  const [data, setData] = useState(initial);
  const [q, setQ] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [stale, setStale] = useState(false);
  const qRef = useRef(q);
  qRef.current = q;

  async function load() {
    try {
      const res = await fetch(`/api/admin/batches?q=${encodeURIComponent(qRef.current)}`, { cache: "no-store" });
      if (res.status === 401) return void (location.href = "/admin/login");
      if (!res.ok) throw new Error();
      setData(await res.json());
      setNow(Date.now());
      setStale(false);
    } catch {
      setStale(true);
    }
  }

  // Poll every 15 s while the tab is visible.
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && load(), 15000);
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Debounced search.
  useEffect(() => {
    const id = setTimeout(load, 250);
    return () => clearTimeout(id);
  }, [q]);

  return (
    <div className="space-y-4">
      <StorageMeter used={data.usedBytes} />
      <div className="flex items-center gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search by code or name"
          className="w-full max-w-sm rounded-lg border border-neutral-300 bg-white px-3 py-2 outline-none focus:border-blue-500"
        />
        <span className="text-sm text-neutral-500">{data.rows.length} job(s)</span>
        {stale && <span className="text-sm text-amber-700">Offline, retrying…</span>}
      </div>

      {data.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 p-10 text-center text-neutral-500">No jobs.</p>
      ) : (
        <ul className="divide-y divide-neutral-100 overflow-hidden rounded-xl border border-neutral-200 bg-white">
          {data.rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/batch/${r.id}`} className="flex items-center gap-4 px-4 py-3 hover:bg-blue-50">
                <span className="w-20 font-mono text-lg font-bold tracking-wider">{r.code}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.customerName}</p>
                  <p className="truncate text-xs text-neutral-500">
                    {fmtDate(r.createdAt)} · {r.fileCount} file(s) · {formatBytes(r.bytes)}
                    {r.note ? ` · ${r.note}` : ""}
                  </p>
                </div>
                {r.printedAt && <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">printed</span>}
                <span className="w-20 text-right text-sm text-neutral-600" title={`Deletes ${fmtDate(r.expiresAt)}`}>
                  {timeLeft(r.expiresAt, now)}
                  {r.ttlOverrideS !== null && <span className="block text-[10px] text-blue-600">custom</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
