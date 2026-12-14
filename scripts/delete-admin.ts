// Deletes a user and all their sessions.
//   npm run admin:delete -- old@example.com
// Uses DATABASE_URL from ENV_FILE=<file>, else the shell, .env.local or .env.
import { neon } from "@neondatabase/serverless";
import { loadEnv } from "./load-env";

loadEnv();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes("@")) throw new Error("Usage: npm run admin:delete -- old@example.com");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  const sql = neon(process.env.DATABASE_URL);
  console.log(`Database: ${new URL(process.env.DATABASE_URL).host}`);
  // sessions are removed by ON DELETE CASCADE
  const rows = await sql`delete from users where email = ${email} returning email`;
  console.log(rows.length ? `Deleted ${email} and its sessions.` : `No user ${email} found.`);
  const left = await sql`select email from users where role = 'admin' order by email`;
  console.log(`Admins left: ${left.length ? left.map((r) => r.email).join(", ") : "none"}`);
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
