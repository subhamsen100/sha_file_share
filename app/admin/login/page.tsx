"use client";

import { useState } from "react";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Wrong email, password or code.",
  locked: "Too many failed attempts. Try again in 15 minutes.",
  rate_limited: "Too many attempts from this network. Wait a few minutes.",
};

export default function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const f = new FormData(e.currentTarget);
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(Object.fromEntries(f)),
    }).catch(() => null);
    if (res?.ok) {
      location.href = "/admin";
      return;
    }
    const j = await res?.json().catch(() => null);
    setError(MESSAGES[j?.error] ?? "Login failed.");
    setBusy(false);
  }

  const input = "w-full rounded-lg border border-neutral-300 px-3 py-2.5 outline-none focus:border-blue-500";
  return (
    <main className="mx-auto mt-20 max-w-sm px-4">
      <h1 className="mb-6 text-xl font-bold">Admin sign in</h1>
      <form onSubmit={submit} className="space-y-3">
        <input name="email" type="email" required autoComplete="username" placeholder="Email" className={input} />
        <input name="password" type="password" required autoComplete="current-password" placeholder="Password" className={input} />
        <input
          name="totp"
          required
          inputMode="numeric"
          pattern="[0-9 ]{6,7}"
          autoComplete="one-time-code"
          placeholder="6-digit code from authenticator app"
          className={input}
        />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button disabled={busy} className="w-full rounded-lg bg-blue-600 py-2.5 font-semibold text-white disabled:opacity-50">
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </main>
  );
}
