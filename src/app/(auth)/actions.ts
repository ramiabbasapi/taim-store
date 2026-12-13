"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/site-url";
import { safeNext } from "@/lib/safe-next";
import { registerCurrentUserSession } from "@/lib/auth-session";

export type FormState =
  | { error?: string; ok?: string; step?: "sent-signup" | "sent-reset" | "unconfirmed"; email?: string }
  | undefined;

const email = z.string().trim().toLowerCase().email("بريد إلكتروني غير صالح").max(120);
const password = z
  .string()
  .min(8, "كلمة المرور 8 أحرف على الأقل")
  .max(72, "كلمة المرور طويلة جداً")
  .regex(/\p{L}/u, "أضف حرفاً واحداً على الأقل")
  .regex(/\d/, "أضف رقماً واحداً على الأقل");

const first = (e: z.ZodError) => e.issues[0]?.message ?? "بيانات غير صالحة";

/** رسائل عربية لأخطاء Supabase المعروفة (بدون كشف تفاصيل داخلية). */
function authMessage(e: { code?: string; status?: number; message?: string }): string | null {
  const code = (e.code || "").toLowerCase();
  const message = (e.message || "").toLowerCase();
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || e.status === 429 || message.includes("rate limit"))
    return "تم تجاوز عدد المحاولات المسموح. انتظر قليلاً ثم حاول مجدداً.";
  if (code === "weak_password" || message.includes("password") && (message.includes("weak") || message.includes("characters")))
    return "كلمة المرور ضعيفة أو لا تحقق شروط الأمان. استخدم 8 أحرف على الأقل مع حرف ورقم.";
  if (code === "email_not_confirmed" || message.includes("email not confirmed"))
    return "لم يتم تأكيد بريدك الإلكتروني بعد. افتح رسالة التأكيد ثم حاول تسجيل الدخول.";
  if (code === "invalid_credentials" || message.includes("invalid login credentials"))
    return "البريد الإلكتروني أو كلمة المرور غير صحيحة.";
  if (code === "email_address_invalid" || message.includes("invalid email") || message.includes("unable to validate email"))
    return "عنوان البريد الإلكتروني غير صالح. تحقق من كتابته وحاول مجدداً.";
  if (code === "user_already_exists" || code === "email_exists" || message.includes("already registered"))
    return "يوجد حساب مسجل بهذا البريد الإلكتروني. جرّب تسجيل الدخول بدلاً من إنشاء حساب جديد.";
  if (code === "signup_disabled" || message.includes("signups not allowed"))
    return "إنشاء الحسابات متوقف حالياً. يرجى المحاولة لاحقاً.";
  if (code === "user_banned") return "هذا الحساب موقوف حالياً. تواصل مع إدارة المتجر للمساعدة.";
  if (code === "same_password") return "اختر كلمة مرور مختلفة عن كلمة المرور الحالية.";
  if (code === "validation_failed") return "بعض البيانات المدخلة غير صحيحة. راجع الحقول وحاول مجدداً.";
  return null;
}

/** Google OAuth requires the Google provider and redirect URL to be enabled in Supabase Auth settings. */
export async function signInWithGoogle(): Promise<void> {
  const sb = await supabaseServer();
  const site = await getSiteUrl();
  const { data, error } = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${site}/auth/callback` },
  });
  if (error || !data.url) redirect("/login?error=oauth");
  redirect(data.url);
}

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const r = z.object({ email, password: z.string().min(1, "أدخل كلمة المرور") }).safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: first(r.error) };
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword(r.data);
  if (error) {
    // Supabase يتحقق من كلمة المرور أولاً، فهذا الرد لا يكشف وجود حساب لمن لا يعرف كلمة المرور
    if (error.code === "email_not_confirmed")
      return { error: "بريدك لم يُفعَّل بعد. افتح رسالة التأكيد في بريدك، أو اطلب رسالة جديدة.", step: "unconfirmed", email: r.data.email };
    return { error: authMessage(error) ?? "تعذّر تسجيل الدخول بسبب مشكلة في التحقق من الحساب. حاول مجدداً بعد التأكد من بياناتك." };
  }
  if (!(await registerCurrentUserSession(sb))) {
    await sb.auth.signOut({ scope: "local" });
    return { error: "تعذّر تأمين جلسة الدخول. يرجى المحاولة مجدداً." };
  }
  redirect(safeNext(fd.get("next")));
}

export async function signUp(_: FormState, fd: FormData): Promise<FormState> {
  const r = z.object({ name: z.string().trim().min(2, "الاسم قصير").max(60), email, password, currency: z.enum(["USD", "SYP"]).default("USD") }).safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: first(r.error) };
  const sb = await supabaseServer();
  const { data: registrationSetting } = await sb.from("settings").select("value").eq("key", "registration_open").maybeSingle();
  if (registrationSetting?.value === "0") return { error: "التسجيل مغلق مؤقتاً. يرجى المحاولة لاحقاً أو التواصل مع الدعم." };
  const site = await getSiteUrl();
  const { data, error } = await sb.auth.signUp({
    email: r.data.email,
    password: r.data.password,
    options: { data: { name: r.data.name, preferred_currency: r.data.currency }, emailRedirectTo: `${site}/auth/callback` },
  });
  if (error) return { error: authMessage(error) ?? "تعذّر إنشاء الحساب بسبب مشكلة في بيانات التسجيل أو إعدادات المصادقة. حاول مجدداً." };
  if (data.session) {
    if (!(await registerCurrentUserSession(sb))) {
      await sb.auth.signOut({ scope: "local" });
      return { error: "تعذّر تأمين جلسة الحساب. يرجى تسجيل الدخول مجدداً." };
    }
    redirect("/");
  }
  // نفس الرد سواء كان البريد جديداً أو مسجلاً: لا نكشف وجود الحسابات
  return { step: "sent-signup", email: r.data.email };
}

export async function requestReset(_: FormState, fd: FormData): Promise<FormState> {
  const r = z.object({ email }).safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: first(r.error) };
  const sb = await supabaseServer();
  const site = await getSiteUrl();
  const { error } = await sb.auth.resetPasswordForEmail(r.data.email, { redirectTo: `${site}/auth/callback?next=/reset-password` });
  if (error) { const m = authMessage(error); if (m) return { error: m }; }
  return { step: "sent-reset", email: r.data.email };
}

/** إعادة إرسال رسالة التأكيد أو الاستعادة (يُستدعى من زر «إعادة الإرسال»). */
export async function resendEmail(kind: "signup" | "reset", emailRaw: string): Promise<{ ok?: string; error?: string }> {
  const p = email.safeParse(emailRaw);
  if (!p.success) return { error: first(p.error) };
  const sb = await supabaseServer();
  const site = await getSiteUrl();
  const { error } =
    kind === "signup"
      ? await sb.auth.resend({ type: "signup", email: p.data, options: { emailRedirectTo: `${site}/auth/callback` } })
      : await sb.auth.resetPasswordForEmail(p.data, { redirectTo: `${site}/auth/callback?next=/reset-password` });
  if (error) return { error: authMessage(error) ?? "تعذّر إعادة الإرسال، حاول بعد قليل" };
  return { ok: "أرسلنا الرسالة من جديد 📬" };
}

export async function updatePassword(_: FormState, fd: FormData): Promise<FormState> {
  const r = z
    .object({ password, confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "كلمتا المرور غير متطابقتين", path: ["confirm"] })
    .safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: first(r.error) };
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return { error: "انتهت صلاحية الرابط. اطلب رابط استعادة جديداً." };
  const { error } = await sb.auth.updateUser({ password: r.data.password });
  if (error) {
    if (error.code === "same_password") return { error: "اختر كلمة مرور مختلفة عن القديمة" };
    return { error: authMessage(error) ?? "تعذّر تغيير كلمة المرور، حاول مجدداً" };
  }
  redirect("/");
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/");
}

/** إنهاء الجلسة الحالية فقط عند انتهاء مهلة عدم النشاط، دون تسجيل الخروج من بقية الأجهزة. */
export async function idleSignOut(): Promise<void> {
  const sb = await supabaseServer();
  await sb.auth.signOut({ scope: "local" });
  redirect("/login?reason=idle");
}
