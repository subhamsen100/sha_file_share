// Applies the SQL files in ./drizzle over Neon's HTTP driver (no WebSocket needed).
//   npm run db:migrate
// Uses DATABASE_URL from ENV_FILE=<file>, else the shell, .env.local or .env.
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { loadEnv } from "./load-env";

loadEnv();

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  console.log(`Migrating ${new URL(url).host} …`);
  await migrate(drizzle(neon(url)), { migrationsFolder: "drizzle" });
  const sql = neon(url);
  const tables = await sql`
    select table_name from information_schema.tables
    where table_schema = 'public' order by table_name`;
  console.log("Done. Tables:", tables.map((t) => t.table_name).join(", "));
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
