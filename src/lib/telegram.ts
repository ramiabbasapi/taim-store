import "server-only";
import { createHash } from "node:crypto";

export function telegramBotToken() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  return token;
}

export function telegramBotUsername() {
  const username = process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, "");
  if (!username || !/^[A-Za-z0-9_]{5,32}$/.test(username)) throw new Error("TELEGRAM_BOT_USERNAME is not configured");
  return username;
}

/** Derive Telegram's webhook secret from the server-only bot token; no extra secret needs to be copied into Railway. */
export function telegramWebhookSecret() {
  return createHash("sha256").update("TAIM_STORE_TELEGRAM_WEBHOOK:").update(telegramBotToken()).digest("hex");
}

export async function telegramApi<T = unknown>(method: string, payload: Record<string, unknown>): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${telegramBotToken()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const result = await response.json() as { ok?: boolean; result?: T; description?: string };
  if (!response.ok || !result.ok) throw new Error(result.description || `Telegram API error: ${method}`);
  return result.result as T;
}

export async function ensureTelegramWebhook() {
  const secret = telegramWebhookSecret();
  await telegramApi("setWebhook", {
    url: "https://taim-store.me/api/telegram/webhook",
    secret_token: secret,
    allowed_updates: ["message"],
  });
  return secret;
}
