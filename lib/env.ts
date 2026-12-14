export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export const STORAGE_LIMIT_BYTES = 10 * 1024 ** 3; // R2 free tier
export const STORAGE_HARD_STOP = 0.97; // refuse new uploads above this fraction
export const PENDING_CAP_BYTES = 2 * 1024 ** 3; // bytes reserved by in-flight batches
export const MAX_TTL_S = 90 * 86400; // matches the R2 lifecycle rule
export const MIN_TTL_S = 3600;
export const PENDING_TIMEOUT_S = 3600;
export const UPLOAD_URL_TTL_S = 3600;
