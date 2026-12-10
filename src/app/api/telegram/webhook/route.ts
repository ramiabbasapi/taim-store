import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { telegramApi, telegramWebhookSecret } from "@/lib/telegram";

export const dynamic = "force-dynamic";

type TelegramUpdate = {
  message?: {
    text?: string;
    chat?: { id?: number | string; type?: string };
    from?: { username?: string };
  };
};

function sameSecret(received: string | null, expected: string) {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET() {
  return NextResponse.json({ ok: true, service: "telegram-webhook" });
}

export async function POST(request: Request) {
  let expected: string;
  try { expected = telegramWebhookSecret(); }
  catch { return NextResponse.json({ ok: false }, { status: 503 }); }
  if (!sameSecret(request.headers.get("x-telegram-bot-api-secret-token"), expected)) {
    console.error("Telegram webhook rejected request: invalid secret header");
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  let update: TelegramUpdate;
  try { update = await request.json() as TelegramUpdate; }
  catch { return NextResponse.json({ ok: true }); }

  const message = update.message;
  const chatId = message?.chat?.id;
  const text = message?.text?.trim() || "";
  if (chatId === undefined || message?.chat?.type !== "private" || !text.startsWith("/start")) {
    return NextResponse.json({ ok: true });
  }

  const token = text.split(/\s+/, 2)[1] || "";
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(token)) {
    console.info("Telegram webhook received /start without a valid link payload");
    await telegramApi("sendMessage", { chat_id: chatId, text: "أهلاً بك في TAIM STORE ❤️\nلربط حسابك، ارجع إلى صفحة حسابي في المتجر واضغط «ربط حساب تلغرام»، ثم افتح زر «أكمل الربط» مباشرة حتى يتم إرسال رمز الربط تلقائياً." }).catch((error) => console.error("Telegram welcome reply failed", error));
    return NextResponse.json({ ok: true });
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const admin = supabaseAdmin() as any;
  const { data: link, error } = await admin.from("telegram_link_tokens")
    .select("id,user_id,expires_at,consumed_at")
    .eq("token_hash", tokenHash).maybeSingle();

  if (error || !link || link.consumed_at || new Date(link.expires_at).getTime() < Date.now()) {
    console.error("Telegram link token lookup failed", { hasError: Boolean(error), found: Boolean(link), consumed: Boolean(link?.consumed_at), expired: Boolean(link && new Date(link.expires_at).getTime() < Date.now()) });
    await telegramApi("sendMessage", { chat_id: chatId, text: "رابط الربط غير صالح أو انتهت صلاحيته. أنشئ رابطاً جديداً من صفحة حسابك في TAIM STORE." }).catch((sendError) => console.error("Telegram invalid-link reply failed", sendError));
    return NextResponse.json({ ok: true });
  }

  const telegramUsername = message?.from?.username || null;
  const { error: profileError } = await admin.from("profiles").update({
    telegram_chat_id: String(chatId),
    telegram_username: telegramUsername,
    telegram_linked_at: new Date().toISOString(),
  }).eq("id", link.user_id);
  if (profileError) {
    await telegramApi("sendMessage", { chat_id: chatId, text: "تعذر إكمال الربط حالياً. حاول إنشاء رابط جديد من المتجر." }).catch(() => undefined);
    return NextResponse.json({ ok: true });
  }

  await admin.from("telegram_link_tokens").update({ consumed_at: new Date().toISOString() })
    .eq("id", link.id).is("consumed_at", null);
  await telegramApi("sendMessage", {
    chat_id: chatId,
    text: "تم ربط حسابك في TAIM STORE بنجاح ✅\nستصلك إشعارات طلباتك وتحديثات حالتها هنا.",
  }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
