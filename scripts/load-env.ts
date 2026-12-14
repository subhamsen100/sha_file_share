import { existsSync } from "node:fs";

/** Loads .env.local, then .env (Next.js order: values already set win). */
export function loadEnv(): void {
  for (const f of [".env.local", ".env"]) {
    if (existsSync(f)) process.loadEnvFile(f);
  }
}
