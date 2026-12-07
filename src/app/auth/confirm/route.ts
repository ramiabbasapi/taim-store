import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

const TYPES: EmailOtpType[] = ["signup", "email", "recovery", "invite", "magiclink", "email_change"];

/**
 * رابط الإيميل يصل هنا: /auth/confirm?token_hash=...&type=email
 * نتحقق من الرمز على الخادم ثم نحوّل المستخدم. لا يعتمد على متصفح التسجيل نفسه،
 * فيعمل لو فتح المستخدم الرسالة من هاتفه وسجّل من اللابتوب.
 */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const tokenHash = sp.get("token_hash");
  const type = sp.get("type") as EmailOtpType | null;
  const next = safeNext(sp.get("next"), type === "recovery" ? "/reset-password" : "/");

  if (tokenHash && type && TYPES.includes(type)) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) redirect(next);
  }
  redirect("/login?error=link");
}
