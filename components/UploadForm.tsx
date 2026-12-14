"use client";

import { useEffect, useRef, useState } from "react";
import { ACCEPT_ATTR, extOf, isAllowedName } from "@/lib/filetypes";
import { LOCALE, t, type Dict, type Lang } from "@/lib/i18n";
import { formatBytes } from "@/lib/text";

type Limits = { maxFiles: number; maxFileMb: number; maxBatchMb: number };
type Status = "queued" | "uploading" | "done" | "failed";
type Item = { key: string; file: File; status: Status; progress: number };
type Rejected = { name: string; reason: string };
type Result = { code: string; expiresAt: string; rejected: Rejected[] };
type ApiError = { error: string; max?: number; file?: string; rejected?: Rejected[] };

const MB = 1024 * 1024;
const PARALLEL = 3;
const RETRIES = 3;
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "";
const R2_ORIGIN = process.env.NEXT_PUBLIC_R2_ORIGIN ?? "";

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, o: Record<string, unknown>) => string;
      reset: (id: string) => void;
    };
    __tsReady?: () => void;
  }
}

export default function UploadForm({ lang, d, limits }: { lang: Lang; d: Dict; limits: Limits }) {
  const [items, setItems] = useState<Item[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [messages, setMessages] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [rejected, setRejected] = useState<Rejected[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const tsBox = useRef<HTMLDivElement>(null);
  const ts = useRef<{ started: boolean; id?: string; token?: string; waiters: ((t: string) => void)[] }>({
    started: false,
    waiters: [],
  });

  // Ask before leaving mid-upload.
  useEffect(() => {
    if (!sending) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [sending]);

  /** Turnstile and the R2 connection warm up on first file pick, not on page load. */
  function warmUp() {
    if (ts.current.started) return;
    ts.current.started = true;
    if (R2_ORIGIN) {
      const l = document.createElement("link");
      l.rel = "preconnect";
      l.href = R2_ORIGIN;
      l.crossOrigin = "anonymous";
      document.head.appendChild(l);
    }
    if (!SITE_KEY) return;
    window.__tsReady = () => {
      ts.current.id = window.turnstile!.render(tsBox.current!, {
        sitekey: SITE_KEY,
        appearance: "interaction-only",
        language: lang,
        callback: (tok: string) => {
          ts.current.token = tok;
          ts.current.waiters.splice(0).forEach((w) => w(tok));
        },
        "expired-callback": () => (ts.current.token = undefined),
      });
    };
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=__tsReady";
    s.async = true;
    document.head.appendChild(s);
  }

  function turnstileToken(): Promise<string> {
    if (!SITE_KEY) return Promise.resolve("");
    const take = (tok: string) => {
      // Tokens are single-use: start a fresh one for a possible retry.
      ts.current.token = undefined;
      if (ts.current.id) window.turnstile?.reset(ts.current.id);
      return tok;
    };
    if (ts.current.token) return Promise.resolve(take(ts.current.token));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("bot_check_failed")), 30000);
      ts.current.waiters.push((tok) => {
        clearTimeout(timer);
        resolve(take(tok));
      });
    });
  }

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    warmUp();
    const msgs: string[] = [];
    const next = [...items];
    for (const file of Array.from(list)) {
      if (!isAllowedName(file.name)) msgs.push(t(d, "type_not_allowed", { file: file.name }));
      else if (file.size === 0) msgs.push(t(d, "empty_file", { file: file.name }));
      else if (file.size > limits.maxFileMb * MB)
        msgs.push(t(d, "file_too_large", { file: file.name, max: limits.maxFileMb }));
      else if (next.some((i) => i.file.name === file.name && i.file.size === file.size))
        msgs.push(t(d, "duplicate", { file: file.name }));
      else if (next.length >= limits.maxFiles) {
        msgs.push(t(d, "too_many_files", { max: limits.maxFiles }));
        break;
      } else next.push({ key: crypto.randomUUID(), file, status: "queued", progress: 0 });
    }
    setItems(next);
    setMessages(msgs);
    setRejected([]);
    if (inputRef.current) inputRef.current.value = "";
  }

  const total = items.reduce((n, i) => n + i.file.size, 0);
  const patch = (key: string, p: Partial<Item>) =>
    setItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...p } : i)));

  async function send() {
    setMessages([]);
    setRejected([]);
    if (!items.length) return setMessages([t(d, "no_files")]);
    if (name.trim().length < 2) return setMessages([t(d, "name_required")]);
    if (total > limits.maxBatchMb * MB) return setMessages([t(d, "batch_too_large", { max: limits.maxBatchMb })]);

    setSending(true);
    setItems((cur) => cur.map((i) => ({ ...i, status: "queued", progress: 0 })));
    try {
      const turnstile = await turnstileToken();
      const init = await postJson<{ batchId: string; secret: string; uploads: { fileId: string; url: string }[] }>(
        "/api/uploads/init",
        {
          name,
          note,
          lang,
          turnstileToken: turnstile,
          files: items.map((i) => ({ name: i.file.name, size: i.file.size })),
        },
      );

      // Same order as sent. One file failing does not stop the others.
      const jobs = items.map((item, idx) => ({ item, url: init.uploads[idx].url }));
      let cursor = 0;
      await Promise.all(
        Array.from({ length: Math.min(PARALLEL, jobs.length) }, async () => {
          while (cursor < jobs.length) {
            const { item, url } = jobs[cursor++];
            patch(item.key, { status: "uploading" });
            const okUpload = await putWithRetry(url, item.file, (p) => patch(item.key, { progress: p }));
            patch(item.key, { status: okUpload ? "done" : "failed", progress: okUpload ? 1 : 0 });
          }
        }),
      );

      const res = await postJson<Result>("/api/uploads/complete", { batchId: init.batchId, secret: init.secret }, 2);
      setResult(res);
    } catch (e) {
      const err = (e as { api?: ApiError }).api;
      if (err?.rejected) setRejected(err.rejected);
      setMessages([err ? t(d, err.error, { max: err.max ?? "", file: err.file ?? "" }) : t(d, (e as Error).message)]);
      setItems((cur) => cur.map((i) => ({ ...i, status: "queued", progress: 0 })));
    } finally {
      setSending(false);
    }
  }

  function reset() {
    setItems([]);
    setNote("");
    setResult(null);
    setMessages([]);
    setRejected([]);
  }

  if (result) {
    const when = new Intl.DateTimeFormat(LOCALE[lang], { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(result.expiresAt),
    );
    return (
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center" aria-live="polite">
        <h2 className="text-lg font-semibold text-emerald-900">✓ {d.doneTitle}</h2>
        <p className="mt-4 text-sm text-neutral-600">{d.yourCode}</p>
        <p className="mt-1 font-mono text-5xl font-bold tracking-[0.25em] text-neutral-900 select-all">{result.code}</p>
        <p className="mt-3 text-neutral-700">{d.showCode}</p>
        <p className="mt-1 text-sm text-neutral-500">{t(d, "deletesAt", { time: when })}</p>
        {result.rejected.length > 0 && <RejectedList d={d} list={result.rejected} />}
        <button type="button" onClick={reset} className="mt-6 w-full rounded-xl border border-neutral-300 bg-white py-3 font-medium">
          {d.sendMore}
        </button>
      </section>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!sending) send();
      }}
      className="space-y-4"
    >
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!sending) addFiles(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
          dragging ? "border-blue-500 bg-blue-50" : "border-neutral-300 bg-white hover:border-blue-400"
        } ${sending ? "pointer-events-none opacity-50" : ""}`}
      >
        <svg aria-hidden width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-blue-600">
          <path d="M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="mt-2 text-base font-semibold text-blue-700">{d.drop}</span>
        <span className="text-sm text-neutral-500">{d.dropHint}</span>
        <span className="mt-2 text-xs text-neutral-500">
          {d.allowed} · {t(d, "limits", { n: limits.maxFiles, max: limits.maxFileMb })}
        </span>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT_ATTR}
          className="sr-only"
          disabled={sending}
          onChange={(e) => addFiles(e.target.files)}
        />
      </label>

      {items.length > 0 && (
        <ul className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-white">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-3 px-3 py-2.5">
              <span className="w-12 shrink-0 rounded bg-neutral-100 py-1 text-center text-[11px] font-semibold uppercase text-neutral-600">
                {extOf(i.file.name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{i.file.name}</p>
                <div className="flex items-center gap-2 text-xs text-neutral-500">
                  <span>{formatBytes(i.file.size)}</span>
                  {sending && <span className={i.status === "failed" ? "text-red-600" : ""}>{statusLabel(d, i.status)}</span>}
                </div>
                {sending && (
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-neutral-100">
                    <div
                      className={`h-full transition-[width] ${i.status === "failed" ? "bg-red-500" : "bg-blue-600"}`}
                      style={{ width: `${Math.round(i.progress * 100)}%` }}
                    />
                  </div>
                )}
              </div>
              {!sending && (
                <button
                  type="button"
                  onClick={() => setItems((cur) => cur.filter((x) => x.key !== i.key))}
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-xl text-neutral-400 hover:bg-neutral-100 hover:text-red-600"
                  aria-label={`${d.remove} ${i.file.name}`}
                >
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div>
        <label htmlFor="name" className="mb-1 block text-sm font-medium">
          {d.nameLabel}
        </label>
        <input
          id="name"
          required
          minLength={2}
          maxLength={80}
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={d.namePlaceholder}
          disabled={sending}
          className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-3 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
        />
      </div>
      <div>
        <label htmlFor="note" className="mb-1 block text-sm font-medium">
          {d.noteLabel}
        </label>
        <input
          id="note"
          maxLength={300}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={d.notePlaceholder}
          disabled={sending}
          className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-3 text-base outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200"
        />
      </div>

      <div ref={tsBox} />

      {(messages.length > 0 || rejected.length > 0) && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          {messages.map((m, i) => (
            <p key={i}>{m}</p>
          ))}
          {rejected.length > 0 && <RejectedList d={d} list={rejected} />}
        </div>
      )}

      <button
        type="submit"
        disabled={sending || items.length === 0}
        className="w-full rounded-xl bg-blue-600 py-4 text-lg font-semibold text-white shadow-sm active:bg-blue-700 disabled:bg-neutral-300"
      >
        {sending ? d.sending : t(d, "send", { n: items.length || "" })}
      </button>
      {sending && <p className="text-center text-sm text-neutral-500">{d.dontClose}</p>}
    </form>
  );
}

function RejectedList({ d, list }: { d: Dict; list: Rejected[] }) {
  return (
    <div className="mt-3 text-left text-sm text-red-800">
      <p className="font-medium">{d.someRejected}</p>
      <ul className="mt-1 list-disc pl-5">
        {list.map((r, i) => (
          <li key={i}>
            {r.name}: {t(d, r.reason)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function statusLabel(d: Dict, s: Status): string {
  return s === "queued" ? d.waiting : s === "uploading" ? "…" : s === "done" ? d.done : d.failed;
}

async function postJson<T>(url: string, body: unknown, retries = 0): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      if (attempt < retries) {
        await sleep(1000 * 2 ** attempt);
        continue;
      }
      throw new Error("network");
    }
    const data = await res.json().catch(() => ({ error: "server_error" }));
    if (res.ok) return data as T;
    if (res.status >= 500 && res.status !== 503 && res.status !== 507 && attempt < retries) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    throw Object.assign(new Error(data.error), { api: data as ApiError });
  }
}

/** XHR for upload progress. Retries with backoff; resolves false after the last failure. */
async function putWithRetry(url: string, file: File, onProgress: (p: number) => void): Promise<boolean> {
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt) await sleep(1000 * 2 ** (attempt - 1));
    const ok = await new Promise<boolean>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url);
      xhr.setRequestHeader("Content-Type", "application/octet-stream");
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
      xhr.onerror = xhr.ontimeout = xhr.onabort = () => resolve(false);
      xhr.send(file);
    });
    if (ok) return true;
    onProgress(0);
  }
  return false;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
