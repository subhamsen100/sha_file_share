import "server-only";
import { formatBytes } from "./text";

/** Telegram message on each completed upload. No-op when not configured. */
export async function notifyUpload(b: { id: string; code: string; name: string; files: number; bytes: number }) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  const site = process.env.SITE_URL ?? "";
  const text =
    `New upload ${b.code}\n${b.name}\n${b.files} file(s), ${formatBytes(b.bytes)}` +
    (site ? `\n${site}/admin/batch/${b.id}` : "");
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.error("telegram notify failed", e);
  }
}
