import "server-only";

/** Skipped when TURNSTILE_SECRET_KEY is unset (local dev). */
export async function verifyTurnstile(token: unknown, ip: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return process.env.NODE_ENV !== "production";
  if (typeof token !== "string" || !token) {
    console.error("turnstile: no token sent. Was NEXT_PUBLIC_TURNSTILE_SITE_KEY set before the build?");
    return false;
  }
  const body = new URLSearchParams({ secret, response: token, remoteip: ip });
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(5000),
    });
    const j = (await r.json()) as { success?: boolean; "error-codes"?: string[]; hostname?: string };
    if (j.success !== true) console.error("turnstile: rejected", j["error-codes"], j.hostname);
    return j.success === true;
  } catch (e) {
    console.error("turnstile: siteverify unreachable", e);
    return false;
  }
}
