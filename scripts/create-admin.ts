// Creates (or resets) the admin account and prints a new TOTP secret.
//   npm run admin:create -- admin@example.in
// Reads DATABASE_URL from .env.local. Prompts for the password.
import { createInterface } from "node:readline/promises";
import { neon } from "@neondatabase/serverless";
import { Secret, TOTP } from "otpauth";
import { hashPassword } from "../lib/password";

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes("@")) throw new Error("Usage: npm run admin:create -- you@example.in");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (.env.local)");

  const password = await askHidden("Password (min 12 chars): ");
  if (password.length < 12) throw new Error("Password must be at least 12 characters");

  const secret = new Secret({ size: 20 });
  const totp = new TOTP({ issuer: "Suman Uploads", label: email, secret, algorithm: "SHA1", digits: 6, period: 30 });
  const sql = neon(process.env.DATABASE_URL);
  await sql`
    insert into users (email, password_hash, totp_secret, role)
    values (${email}, ${await hashPassword(password)}, ${secret.base32}, 'admin')
    on conflict (email) do update set
      password_hash = excluded.password_hash, totp_secret = excluded.totp_secret,
      role = 'admin', failed_logins = 0, locked_until = null, totp_last_step = null`;
  await sql`delete from sessions where user_id = (select id from users where email = ${email})`;

  console.log(`\nAdmin ${email} saved.`);
  console.log("Add this to your authenticator app (Google Authenticator, Aegis, 1Password):");
  console.log(`  Secret: ${secret.base32}`);
  console.log(`  URI:    ${totp.toString()}`);
  console.log("Clear your terminal afterwards.");
}

/** Prompt without echoing the typed characters. */
async function askHidden(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const out = rl as unknown as { _writeToOutput: (s: string) => void };
  process.stdout.write(prompt);
  out._writeToOutput = () => {};
  const answer = await rl.question("");
  rl.close();
  process.stdout.write("\n");
  return answer;
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
