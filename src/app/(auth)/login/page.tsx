import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { signIn, signInWithGoogle } from "../actions";

export const metadata: Metadata = { title: "تسجيل الدخول | TAIM STORE" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return <AuthForm mode="login" action={signIn} next={next} notice={error === "link" ? "الرابط غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً." : error === "oauth" ? "تعذر بدء تسجيل الدخول عبر Google. تحقق من إعدادات OAuth في Supabase." : undefined} googleAction={signInWithGoogle} />;
}
