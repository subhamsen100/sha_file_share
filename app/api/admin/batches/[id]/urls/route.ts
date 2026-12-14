import { and, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { db, schema } from "@/lib/db";
import { logEvent } from "@/lib/events";
import { PREVIEW_MIME } from "@/lib/filetypes";
import { fail, ok } from "@/lib/http";
import { presignGet } from "@/lib/r2";

export const runtime = "nodejs";
const { batches, files } = schema;

/**
 * 60-second presigned GETs.
 *   ?mode=download&file=<id>  one file as an attachment
 *   ?mode=preview&file=<id>   inline, only for raster images and PDF (never SVG)
 *   ?mode=zip                 every file, for the in-browser ZIP
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const u = await requireAdmin();
  if (u instanceof Response) return u;
  const { id } = await params;
  const sp = new URL(req.url).searchParams;
  const mode = sp.get("mode");
  const fileId = sp.get("file");

  const rows = await db()
    .select({ code: batches.code, id: files.id, name: files.originalName, ext: files.ext, key: files.r2Key })
    .from(files)
    .innerJoin(batches, eq(batches.id, files.batchId))
    .where(and(eq(files.batchId, id), eq(files.status, "ready")));
  if (!rows.length) return fail("not_found", 404);

  if (mode === "zip") {
    const urls = await Promise.all(
      rows.map(async (r) => ({ id: r.id, name: r.name, url: await presignGet(r.key, r.name) })),
    );
    await logEvent(u.email, "download_zip", rows[0].code, { files: rows.length });
    return ok({ code: rows[0].code, files: urls });
  }

  const f = rows.find((r) => r.id === fileId);
  if (!f) return fail("not_found", 404);
  if (mode === "preview") {
    const mime = PREVIEW_MIME[f.ext];
    if (!mime) return fail("no_preview", 400);
    return ok({ url: await presignGet(f.key, f.name, { inline: true, contentType: mime }) });
  }
  await logEvent(u.email, "download", f.code, { file: f.name });
  return ok({ url: await presignGet(f.key, f.name) });
}
