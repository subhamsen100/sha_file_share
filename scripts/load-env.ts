import { existsSync } from "node:fs";

/**
 * Loads env files without the shell (so "&" or "$" in values is safe).
 * ENV_FILE=.env.production.local npm run db:migrate  → that file only.
 * Otherwise .env.local, then .env. Values already in the shell win.
 */
export function loadEnv(): void {
  const only = process.env.ENV_FILE;
  if (only) {
    if (!existsSync(only)) throw new Error(`ENV_FILE ${only} not found`);
    process.loadEnvFile(only);
    return;
  }
  for (const f of [".env.local", ".env"]) {
    if (existsSync(f)) process.loadEnvFile(f);
  }
}
