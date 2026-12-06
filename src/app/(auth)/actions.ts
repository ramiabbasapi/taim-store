"use server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";

export type FormState = { error?: string; ok?: string } | undefined;

const email = z.string().trim().email("بريد إلكتروني غير صالح").max(120);
const password = z.string().min(8, "كلمة المرور 8 أحرف على الأقل").max(72);

/** يمنع إعادة التوجيه إلى مواقع خارجية: مسار داخلي فقط. */
function safeNext(v: FormDataEntryValue | null) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.includes("\\") ? s : "/";
}
const first = (e: z.ZodError) => e.issues[0]?.message ?? "بيانات غير صالحة";

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const r = z.object({ email, password: z.string().min(1, "أدخل كلمة المرور") }).safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: first(r.error) };
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword(r.data);
  if (error) return { error: "بيانات الدخول غير صحيحة" };
  redirect(safeNext(fd.get("next")));
}

export async function signUp(_: FormState, fd: FormData): Promise<FormState> {
  const r = z.object({ name: z.string().trim().min(2, "الاسم قصير").max(60), email, password }).safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: first(r.error) };
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.signUp({
    email: r.data.email, password: r.data.password,
    options: { data: { name: r.data.name }, emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/login` },
  });
  if (error) return { error: "تعذّر إنشاء الحساب، تحقق من البيانات أو جرّب بريداً آخر" };
  if (data.session) redirect("/");
  return { ok: "تم إنشاء الحساب. افتح رسالة التأكيد في بريدك ثم سجّل الدخول." };
}

export async function requestReset(_: FormState, fd: FormData): Promise<FormState> {
  const r = z.object({ email }).safeParse(Object.fromEntries(fd));
  if (!r.success) return { error: first(r.error) };
  const sb = await supabaseServer();
  await sb.auth.resetPasswordForEmail(r.data.email, { redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/login` });
  // نفس الرد دائماً حتى لا نكشف وجود البريد من عدمه
  return { ok: "إن كان البريد مسجلاً فسيصلك رابط الاستعادة." };
}

export async function signOut() {
  const sb = await supabaseServer();
  await sb.auth.signOut();
  redirect("/");
}
