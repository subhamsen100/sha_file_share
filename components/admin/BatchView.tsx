"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PREVIEW_MIME } from "@/lib/filetypes";
import { formatBytes } from "@/lib/text";
import { fmtDate, timeLeft, TIMER_PRESETS } from "@/lib/time";

type FileRow = { id: string; originalName: string; ext: string; size: number };
type Batch = {
  id: string;
  code: string;
  customerName: string;
  note: string | null;
  createdAt: string;
  expiresAt: string | null;
  printedAt: string | null;
  ttlOverrideS: number | null;
  lang: string;
};

async function api<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  if (res.status === 401) location.href = "/admin/login";
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? "request failed");
  return j as T;
}

export default function BatchView({ data }: { data: { batch: Batch; files: FileRow[] } }) {
  const { batch, files } = data;
  const router = useRouter();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{ url: string; ext: string; name: string } | null>(null);
  const base = `/api/admin/batches/${batch.id}`;

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  const download = (f: FileRow) =>
    run(`dl-${f.id}`, async () => {
      const { url } = await api<{ url: string }>(`${base}/urls?mode=download&file=${f.id}`);
      location.href = url; // Content-Disposition: attachment, so the page stays
    });

  const showPreview = (f: FileRow) =>
    run(`pv-${f.id}`, async () => {
      const { url } = await api<{ url: string }>(`${base}/urls?mode=preview&file=${f.id}`);
      setPreview({ url, ext: f.ext, name: f.originalName });
    });

  const downloadZip = () =>
    run("zip", async () => {
      const { code, files: list } = await api<{ code: string; files: { name: string; url: string }[] }>(
        `${base}/urls?mode=zip`,
      );
      const { zip } = await import("fflate");
      const entries: Record<string, Uint8Array> = {};
      const used = new Set<string>();
      for (const f of list) {
        const res = await fetch(f.url);
        if (!res.ok) throw new Error(`Could not fetch ${f.name}`);
        entries[uniqueName(f.name, used)] = new Uint8Array(await res.arrayBuffer());
      }
      // level 0: images and Office files are already compressed
      const out = await new Promise<Uint8Array>((resolve, reject) =>
        zip(entries, { level: 0 }, (err, d) => (err ? reject(err) : resolve(d))),
      );
      const href = URL.createObjectURL(new Blob([out as BlobPart], { type: "application/zip" }));
      const a = Object.assign(document.createElement("a"), { href, download: `${code}.zip` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 10000);
    });

  const setPrinted = (value: boolean) =>
    run("printed", async () => {
      await api(base, { method: "PATCH", body: JSON.stringify({ action: "printed", value }) });
      router.refresh();
    });

  const setTimer = (seconds: number | null) =>
    run("timer", async () => {
      await api(base, { method: "PATCH", body: JSON.stringify({ action: "timer", seconds }) });
      router.refresh();
    });

  const remove = () => {
    if (!confirm(`Delete job ${batch.code} and all ${files.length} file(s) now? This cannot be undone.`)) return;
    run("delete", async () => {
      await api(base, { method: "DELETE" });
      router.push("/admin");
      router.refresh();
    });
  };

  const total = files.reduce((n, f) => n + f.size, 0);
  const btn = "rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm font-medium hover:bg-neutral-50 disabled:opacity-50";

  return (
    <div className="space-y-5">
      <Link href="/admin" className="text-sm text-blue-700">← Inbox</Link>

      <header className="flex flex-wrap items-start gap-4 rounded-xl border border-neutral-200 bg-white p-4">
        <div className="flex-1">
          <p className="font-mono text-3xl font-bold tracking-widest">{batch.code}</p>
          <p className="mt-1 text-lg font-medium">{batch.customerName}</p>
          {batch.note && <p className="mt-1 rounded bg-yellow-50 px-2 py-1 text-sm">📝 {batch.note}</p>}
          <p className="mt-2 text-sm text-neutral-500">
            Uploaded {fmtDate(batch.createdAt)} · {files.length} file(s) · {formatBytes(total)} · {batch.lang.toUpperCase()}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={downloadZip} disabled={!!busy} className={`${btn} border-blue-600 bg-blue-600 text-white hover:bg-blue-700`}>
            {busy === "zip" ? "Zipping…" : "Download all (ZIP)"}
          </button>
          <button onClick={() => setPrinted(!batch.printedAt)} disabled={!!busy} className={btn}>
            {batch.printedAt ? "✓ Printed (undo)" : "Mark as printed"}
          </button>
          <button onClick={remove} disabled={!!busy} className={`${btn} border-red-300 text-red-700 hover:bg-red-50`}>
            {busy === "delete" ? "Deleting…" : "Delete now"}
          </button>
        </div>
      </header>

      <section className="rounded-xl border border-neutral-200 bg-white p-4">
        <h2 className="font-semibold">Auto-delete</h2>
        <p className="mt-1 text-sm text-neutral-600">
          Deletes {fmtDate(batch.expiresAt)} ({timeLeft(batch.expiresAt)} left) ·{" "}
          {batch.ttlOverrideS === null ? "global default" : "custom timer"}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <span className="self-center text-sm text-neutral-500">Keep for another:</span>
          {TIMER_PRESETS.map((p) => (
            <button key={p.s} onClick={() => setTimer(p.s)} disabled={!!busy} className={btn}>
              {p.label}
            </button>
          ))}
          {batch.ttlOverrideS !== null && (
            <button onClick={() => setTimer(null)} disabled={!!busy} className={btn}>
              Reset to default
            </button>
          )}
        </div>
      </section>

      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white">
        {files.map((f) => (
          <li key={f.id} className="flex items-center gap-3 px-4 py-3">
            <span className="w-12 rounded bg-neutral-100 py-1 text-center text-[11px] font-semibold uppercase text-neutral-600">{f.ext}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{f.originalName}</p>
              <p className="text-xs text-neutral-500">{formatBytes(f.size)}</p>
            </div>
            {PREVIEW_MIME[f.ext] && (
              <button onClick={() => showPreview(f)} disabled={!!busy} className={btn}>
                Preview
              </button>
            )}
            <button onClick={() => download(f)} disabled={!!busy} className={btn}>
              {busy === `dl-${f.id}` ? "…" : "Download"}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-500">
        Open .doc / .xls / .ppt files in Protected View: older Office formats can carry macros.
      </p>

      {preview && (
        <div className="fixed inset-0 z-50 flex flex-col bg-black/80 p-4" onClick={() => setPreview(null)}>
          <div className="mb-2 flex items-center text-white">
            <span className="truncate">{preview.name}</span>
            <button className="ml-auto rounded bg-white/20 px-3 py-1" onClick={() => setPreview(null)}>
              Close
            </button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center" onClick={(e) => e.stopPropagation()}>
            {preview.ext === "pdf" ? (
              <iframe src={preview.url} title={preview.name} className="h-full w-full rounded bg-white" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview.url} alt={preview.name} className="max-h-full max-w-full rounded bg-white object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function uniqueName(name: string, used: Set<string>): string {
  let n = name;
  for (let i = 2; used.has(n.toLowerCase()); i++) {
    const dot = name.lastIndexOf(".");
    n = dot > 0 ? `${name.slice(0, dot)} (${i})${name.slice(dot)}` : `${name} (${i})`;
  }
  used.add(n.toLowerCase());
  return n;
}
