import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { signIn } from "../actions";

export const metadata: Metadata = { title: "تسجيل الدخول | TAIM STORE" };

export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return <AuthForm mode="login" action={signIn} next={next} notice={error === "link" ? "الرابط غير صالح أو انتهت صلاحيته. اطلب رابطاً جديداً." : undefined} />;
}
