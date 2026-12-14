import "server-only";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env, UPLOAD_URL_TTL_S } from "./env";
import { contentDisposition } from "./text";

let client: S3Client | undefined;

function s3(): S3Client {
  client ??= new S3Client({
    region: "auto",
    endpoint: `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env("R2_ACCESS_KEY_ID"),
      secretAccessKey: env("R2_SECRET_ACCESS_KEY"),
    },
    // R2 rejects the CRC32 checksum headers newer SDKs add to presigned PUTs.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return client;
}

const bucket = () => env("R2_BUCKET");

export const UPLOAD_CONTENT_TYPE = "application/octet-stream";

export function objectKey(batchId: string, fileId: string): string {
  return `b/${batchId}/${fileId}`;
}

/** Presigned PUT with the exact size signed in, so the browser cannot send more. */
export function presignPut(key: string, size: number): Promise<string> {
  return getSignedUrl(
    s3(),
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      ContentLength: size,
      ContentType: UPLOAD_CONTENT_TYPE,
    }),
    { expiresIn: UPLOAD_URL_TTL_S, signableHeaders: new Set(["content-length", "content-type"]) },
  );
}

export function presignGet(
  key: string,
  filename: string,
  opts: { inline?: boolean; contentType?: string } = {},
): Promise<string> {
  return getSignedUrl(
    s3(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
      ResponseContentDisposition: contentDisposition(filename, opts.inline ? "inline" : "attachment"),
      ResponseContentType: opts.contentType ?? "application/octet-stream",
    }),
    { expiresIn: 60 },
  );
}

/** Object size, or null if it does not exist. */
export async function headSize(key: string): Promise<number | null> {
  try {
    const r = await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return r.ContentLength ?? null;
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) return null;
    throw e;
  }
}

export async function readHead(key: string, bytes: number): Promise<Uint8Array> {
  const r = await s3().send(
    new GetObjectCommand({ Bucket: bucket(), Key: key, Range: `bytes=0-${bytes - 1}` }),
  );
  return r.Body ? await r.Body.transformToByteArray() : new Uint8Array();
}

/** Deletes in groups of 1000 (the DeleteObjects limit). Missing keys are not an error. */
export async function deleteKeys(keys: string[]): Promise<void> {
  for (let i = 0; i < keys.length; i += 1000) {
    const chunk = keys.slice(i, i + 1000);
    const r = await s3().send(
      new DeleteObjectsCommand({
        Bucket: bucket(),
        Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
      }),
    );
    if (r.Errors?.length) {
      throw new Error(`R2 delete failed for ${r.Errors.length} object(s): ${r.Errors[0].Code}`);
    }
  }
}

/** Removes every object under a prefix, including any orphan the DB does not know about. */
export async function deletePrefix(prefix: string): Promise<void> {
  let token: string | undefined;
  do {
    const r = await s3().send(
      new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }),
    );
    const keys = (r.Contents ?? []).map((o) => o.Key!).filter(Boolean);
    if (keys.length) await deleteKeys(keys);
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
}
