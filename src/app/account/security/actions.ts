"use server";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { ensureTelegramWebhook, telegramApi } from "@/lib/telegram";

export async function createTelegramLink(): Promise<{ url?: string; error?: string }> {
  const { user, sb } = await requireUser();
  let stage: "telegram_auth" | "telegram_webhook" | "database" = "telegram_auth";
  try {
    // Ask Telegram for the canonical bot username instead of trusting a separately
    // configured username that may be missing or mistyped in Railway.
    const bot = await telegramApi<{
      id: number;
      is_bot: boolean;
      username?: string;
    }>("getMe", {});
    if (!bot.is_bot || !bot.username) {
      throw new Error("Telegram getMe did not return a bot username");
    }

    stage = "telegram_webhook";
    await ensureTelegramWebhook();

    stage = "database";
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    const { error: insertError } = await sb.rpc("create_telegram_link_token", {
      p_token_hash: tokenHash,
    });
    if (insertError) throw insertError;

    return { url: `https://t.me/${bot.username}?start=${token}` };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    console.error("Telegram link creation failed", { stage, detail });
    if (stage === "telegram_auth") {
      return { error: "تعذر الاتصال ببوت تلغرام. تحقق من TELEGRAM_BOT_TOKEN في Railway وأن التوكن صحيح." };
    }
    if (stage === "telegram_webhook") {
      return { error: "تم الوصول إلى البوت لكن تعذر تفعيل Webhook. تحقق من أن رابط الموقع يعمل وأن Telegram يستطيع الوصول إلى /api/telegram/webhook." };
    }
    return { error: "تم إعداد البوت، لكن تعذر حفظ رابط الربط في قاعدة البيانات. تحقق من SUPABASE_SERVICE_ROLE_KEY وصلاحيات جدول telegram_link_tokens." };
  }
}

export async function diagnoseTelegramWebhook(): Promise<{ ok?: boolean; username?: string; webhookUrl?: string; pendingUpdates?: number; lastError?: string | null; error?: string }> {
  await requireUser();
  try {
    const bot = await telegramApi<{ username?: string }>("getMe", {});
    let info = await telegramApi<{ url?: string; pending_update_count?: number; last_error_message?: string }>("getWebhookInfo", {});
    if (info.url !== "https://taim-store.me/api/telegram/webhook") {
      await ensureTelegramWebhook();
      info = await telegramApi("getWebhookInfo", {});
    }
    return { ok: info.url === "https://taim-store.me/api/telegram/webhook", username: bot.username, webhookUrl: info.url || "", pendingUpdates: info.pending_update_count || 0, lastError: info.last_error_message || null };
  } catch (error) {
    console.error("Telegram webhook diagnostics failed", error);
    return { error: "تعذر قراءة حالة البوت من تلغرام. تحقق من TELEGRAM_BOT_TOKEN في Railway." };
  }
}
export async function disconnectTelegram(): Promise<{ ok?: boolean; error?: string }> {
  const { user } = await requireUser();
  const admin = supabaseAdmin();
  const { error } = await admin.from("profiles").update({
    telegram_chat_id: null,
    telegram_username: null,
    telegram_linked_at: null,
  }).eq("id", user.id);
  if (error) return { error: "تعذر فصل حساب تلغرام. حاول مجدداً." };
  revalidatePath("/account/security");
  return { ok: true };
}


export async function updateProfile(formData: FormData) {
 const {sb,user}=await requireUser();
 const name=String(formData.get("name")||"").trim().slice(0,100);
 const phone=String(formData.get("phone")||"").trim().slice(0,40);
 const preferred_language=String(formData.get("preferred_language")||"ar").trim();
 const preferred_theme="dark";
 const preferred_currency=String(formData.get("preferred_currency")||"USD").trim();
 if(name.length<2)redirect("/account/security?error=invalid-name");
 if(!["ar","en"].includes(preferred_language))redirect("/account/security?error=invalid-language");
 if(!["USD","SYP"].includes(preferred_currency))redirect("/account/security?error=invalid-currency");
 const {error}=await sb.from("profiles").update({name,phone,preferred_language,preferred_theme,preferred_currency}).eq("id",user.id);
 if(error)redirect("/account/security?error=profile-save");
 revalidatePath("/account/security");
 revalidatePath("/");
 redirect("/account/security?saved=1");
}

type ActionState={error?:string;ok?:string}|undefined;
export async function beginTotpEnrollment():Promise<{id:string;qrCode:string;secret:string}|{error:string}>{
 const {sb}=await requireUser();
 const {data,error}=await sb.auth.mfa.enroll({factorType:"totp",friendlyName:"TAIM STORE"});
 if(error||!data?.totp?.qr_code||!data?.totp?.secret) return {error:"تعذر إنشاء رمز المصادقة. حاول مجدداً."};
 return {id:data.id,qrCode:data.totp.qr_code,secret:data.totp.secret};
}
export async function verifyTotpEnrollment(_:ActionState,formData:FormData):Promise<ActionState>{
 const {sb}=await requireUser();const factorId=String(formData.get("factor_id")||"");const code=String(formData.get("code")||"").replace(/\s/g,"");
 if(!factorId||!/^\d{6}$/.test(code))return {error:"أدخل رمزاً صحيحاً من 6 أرقام"};
 const {data:challenge,error:challengeError}=await sb.auth.mfa.challenge({factorId});
 if(challengeError||!challenge?.id)return {error:"تعذر بدء التحقق. أعد المحاولة."};
 const {error}=await sb.auth.mfa.verify({factorId,challengeId:challenge.id,code});
 if(error)return {error:"الرمز غير صحيح أو انتهت صلاحيته. تحقق من ساعة جهازك وحاول مجدداً."};
 revalidatePath("/account/security");return {ok:"تم تفعيل المصادقة الثنائية بنجاح."};
}
export async function removeTotp(formData:FormData){
 const {sb}=await requireUser();const factorId=String(formData.get("factor_id")||"");if(!factorId)throw new Error("عامل المصادقة غير صالح");
 const {error}=await sb.auth.mfa.unenroll({factorId});if(error)throw new Error("تعذر إلغاء المصادقة الثنائية. قد تحتاج إلى إعادة التحقق أولاً.");
 revalidatePath("/account/security");
}

export async function completeTotpChallenge(_:ActionState,formData:FormData):Promise<ActionState>{
 const {sb}=await requireUser();const factorId=String(formData.get("factor_id")||"");const code=String(formData.get("code")||"").replace(/\s/g,"");
 if(!factorId||!/^\d{6}$/.test(code))return {error:"أدخل رمزاً صحيحاً من 6 أرقام"};
 const {data:challenge,error:challengeError}=await sb.auth.mfa.challenge({factorId});
 if(challengeError||!challenge?.id)return {error:"تعذر بدء التحقق. أعد المحاولة."};
 const {error}=await sb.auth.mfa.verify({factorId,challengeId:challenge.id,code});
 if(error)return {error:"رمز التحقق غير صحيح أو منتهي الصلاحية."};
 revalidatePath("/account/security");return {ok:"تم التحقق من هويتك ورفع مستوى الجلسة."};
}


export async function changeAccountPassword(formData: FormData) {
 const { sb, user } = await requireUser();
 const currentPassword = String(formData.get("current_password") || "");
 const newPassword = String(formData.get("new_password") || "");
 const confirmPassword = String(formData.get("confirm_password") || "");
 if (!user.email) redirect("/account/security?error=password-account");
 if (currentPassword.length === 0 || newPassword.length < 8 || !/[A-Za-z\u0600-\u06FF]/.test(newPassword) || !/\d/.test(newPassword)) {
  redirect("/account/security?error=password-rules");
 }
 if (newPassword !== confirmPassword) redirect("/account/security?error=password-mismatch");
 if (currentPassword === newPassword) redirect("/account/security?error=password-same");
 const { error: verifyError } = await sb.auth.signInWithPassword({ email: user.email, password: currentPassword });
 if (verifyError) redirect("/account/security?error=password-current");
 const { error: updateError } = await sb.auth.updateUser({ password: newPassword });
 if (updateError) redirect("/account/security?error=password-update");
 revalidatePath("/account/security");
 redirect("/account/security?password=changed");
}
