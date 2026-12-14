// Creates (or resets) the admin account and prints a new TOTP secret.
//   npm run admin:create -- admin@example.in
// Reads DATABASE_URL from .env.local or .env. Prompts for the password.
import { createInterface } from "node:readline/promises";
import { neon } from "@neondatabase/serverless";
import { Secret, TOTP } from "otpauth";
import QRCode from "qrcode";
import { hashPassword } from "../lib/password";
import { loadEnv } from "./load-env";

loadEnv();

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes("@")) throw new Error("Usage: npm run admin:create -- you@example.in");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (.env.local or .env)");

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

  console.log(`\nAdmin ${email} saved.\n`);
  console.log("Scan this QR code with your authenticator app (Google Authenticator, Aegis, 1Password):\n");
  console.log(await QRCode.toString(totp.toString(), { type: "terminal", small: true, errorCorrectionLevel: "M" }));
  console.log("Or choose \"Enter a setup key\" and type this key (time-based):");
  console.log(`  ${secret.base32.match(/.{1,4}/g)!.join(" ")}\n`);
  console.log("Do not share the key or a photo of the QR code. Run `clear` afterwards.");
}

/** Prompt without echoing the typed characters (raw mode; Enter ends, Ctrl+C aborts). */
function askHidden(prompt: string): Promise<string> {
  const stdin = process.stdin;
  process.stdout.write(prompt);
  if (!stdin.isTTY) {
    // piped input: read one line
    return new Promise((resolve) => {
      const rl = createInterface({ input: stdin });
      rl.once("line", (line) => {
        rl.close();
        process.stdout.write("\n");
        resolve(line);
      });
    });
  }
  return new Promise((resolve, reject) => {
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const done = (err?: Error) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      process.stdout.write("\n");
      if (err) reject(err);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return done();
        if (ch === "\u0003") return done(new Error("Cancelled"));
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
