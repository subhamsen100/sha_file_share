import { after } from "next/server";
import { inbox } from "@/lib/admin-queries";
import { requireAdmin } from "@/lib/auth";
import { maybePurge } from "@/lib/cleanup";
import { ok } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const u = await requireAdmin();
  if (u instanceof Response) return u;
  const q = new URL(req.url).searchParams.get("q") ?? "";
  after(() => maybePurge());
  return ok(await inbox(q));
}
