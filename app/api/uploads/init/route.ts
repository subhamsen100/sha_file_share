import { after } from "next/server";
import { sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { PENDING_CAP_BYTES, STORAGE_HARD_STOP, STORAGE_LIMIT_BYTES } from "@/lib/env";
import { ALLOWED, extOf } from "@/lib/filetypes";
import { clientIp, fail, ipHash, ok, randomToken, readJson, sha256 } from "@/lib/http";
import { maybePurge } from "@/lib/cleanup";
import { objectKey, presignPut } from "@/lib/r2";
import { underLimit } from "@/lib/ratelimit";
import { getSettings } from "@/lib/settings";
import { generateCode, sanitizeFilename } from "@/lib/text";
import { verifyTurnstile } from "@/lib/turnstile";

export const runtime = "nodejs";

type Body = {
  name?: unknown;
  note?: unknown;
  lang?: unknown;
  turnstileToken?: unknown;
  files?: { name?: unknown; size?: unknown }[];
};

const MB = 1024 * 1024;

export async function POST(req: Request) {
  const body = await readJson<Body>(req);
  if (!body) return fail("bad_request");

  const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) : "";
  const lang = body.lang === "bn" || body.lang === "hi" ? body.lang : "en";
  if (name.length < 2 || name.length > 80) return fail("name_required");

  const list = Array.isArray(body.files) ? body.files : [];
  const s = await getSettings();
  if (list.length === 0) return fail("no_files");
  if (list.length > s.maxFiles) return fail("too_many_files", 400, { max: s.maxFiles });

  const parsed = [];
  let total = 0;
  for (const f of list) {
    const original = typeof f?.name === "string" ? sanitizeFilename(f.name) : "";
    const size = typeof f?.size === "number" && Number.isSafeInteger(f.size) ? f.size : -1;
    const ext = extOf(original);
    if (!(ext in ALLOWED)) return fail("type_not_allowed", 400, { file: original });
    if (size <= 0) return fail("empty_file", 400, { file: original });
    if (size > s.maxFileMb * MB) return fail("file_too_large", 400, { file: original, max: s.maxFileMb });
    total += size;
    parsed.push({ original, ext, size });
  }
  if (total > s.maxBatchMb * MB) return fail("batch_too_large", 400, { max: s.maxBatchMb });

  const ip = clientIp(req);
  const ih = ipHash(ip);
  if (!(await underLimit(`init:${ih}`, 20, 3600))) return fail("rate_limited", 429);
  if (!(await verifyTurnstile(body.turnstileToken, ip))) return fail("bot_check_failed", 403);

  // One query for both global caps.
  const usage = await db().execute<{ pending: string; used: string }>(sql`
    select coalesce(sum(size) filter (where status = 'pending'), 0) as pending,
           coalesce(sum(size), 0) as used
    from files`);
  const pending = Number(usage.rows[0]?.pending ?? 0);
  const used = Number(usage.rows[0]?.used ?? 0);
  if (used + total > STORAGE_LIMIT_BYTES * STORAGE_HARD_STOP) return fail("storage_full", 507);
  if (pending + total > PENDING_CAP_BYTES) return fail("busy", 503);

  const batchId = crypto.randomUUID();
  const secret = randomToken();
  const fileRows = parsed.map((p) => {
    const id = crypto.randomUUID();
    return {
      id,
      batchId,
      originalName: p.original,
      ext: p.ext,
      size: p.size,
      r2Key: objectKey(batchId, id),
    };
  });

  // Codes are unique among live batches; retry on the rare collision.
  let code = "";
  for (let attempt = 0; attempt < 5 && !code; attempt++) {
    const candidate = generateCode();
    try {
      await db().batch([
        db().insert(schema.batches).values({
          id: batchId,
          code: candidate,
          customerName: name,
          note: note || null,
          uploadSecretHash: sha256(secret),
          ipHash: ih,
          lang,
        }),
        db().insert(schema.files).values(fileRows),
      ]);
      code = candidate;
    } catch (e) {
      // drizzle wraps the driver error; the constraint name is in the cause
      const err = e as { message?: string; cause?: { message?: string } };
      if (!`${err.message} ${err.cause?.message}`.includes("batches_code_unique")) throw e;
    }
  }
  if (!code) return fail("server_error", 500);

  const uploads = await Promise.all(
    fileRows.map(async (f) => ({ fileId: f.id, url: await presignPut(f.r2Key, f.size) })),
  );

  after(() => maybePurge());
  return ok({ batchId, secret, code, uploads });
}
