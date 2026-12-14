import { purgeExpired } from "@/lib/cleanup";
import { fail, ok, safeEqual } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

// Vercel Cron sends "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return fail("unauthorized", 401);
  return ok(await purgeExpired());
}
