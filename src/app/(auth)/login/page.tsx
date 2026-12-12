import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { signIn, signInWithGoogle } from "../actions";

export const metadata: Metadata = { title: "تسجيل الدخول | TAIM STORE" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; reason?: string }> }) {
  const { next, error, reason } = await searchParams;
  const notice =
    reason === "other-device"
      ? "تم تسجيل خروجك لأن حسابك سُجّل الدخول من جهاز آخر. لا يمكن استخدام الحساب على جهازين في الوقت نفسه."
      : reason === "idle"
        ? "انتهت جلستك بسبب عدم النشاط حفاظاً على أمان حسابك. يرجى تسجيل الدخول من جديد."
        : error === "link"
          ? "الرابط غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً."
          : error === "oauth"
            ? "تعذر بدء تسجيل الدخول عبر Google. تحقق من إعدادات OAuth في Supabase."
            : error === "session"
              ? "تعذّر تأمين جلسة الدخول. يرجى المحاولة مجدداً."
              : undefined;
  return <AuthForm mode="login" action={signIn} next={next} notice={notice} googleAction={signInWithGoogle} />;
}
