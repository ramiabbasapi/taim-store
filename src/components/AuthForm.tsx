"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Button, Card, Field, Notice } from "@/components/ui";
import type { FormState } from "@/app/(auth)/actions";

type Mode = "login" | "register" | "forgot";
const T = {
  login: { title: "تسجيل الدخول", btn: "دخول" },
  register: { title: "إنشاء حساب", btn: "إنشاء الحساب" },
  forgot: { title: "استعادة كلمة المرور", btn: "إرسال رابط الاستعادة" },
} as const;

export function AuthForm({ mode, action, next }: { mode: Mode; action: (s: FormState, f: FormData) => Promise<FormState>; next?: string }) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <Card className="mx-auto mt-8 max-w-md space-y-4">
      <h1 className="text-2xl font-bold">{T[mode].title}</h1>
      <form action={run} className="space-y-4">
        {mode === "register" && <Field label="الاسم" name="name" autoComplete="name" required />}
        <Field label="البريد الإلكتروني" name="email" type="email" autoComplete="email" dir="ltr" required />
        {mode !== "forgot" && <Field label="كلمة المرور" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} dir="ltr" required />}
        {next && <input type="hidden" name="next" value={next} />}
        {state?.error && <Notice kind="err">{state.error}</Notice>}
        {state?.ok && <Notice kind="ok">{state.ok}</Notice>}
        <Button disabled={pending} className="w-full">{pending ? "جارٍ التنفيذ…" : T[mode].btn}</Button>
      </form>
      <div className="flex justify-between text-sm text-muted">
        {mode !== "login" && <Link href="/login">لديك حساب؟ دخول</Link>}
        {mode !== "register" && <Link href="/register">حساب جديد</Link>}
        {mode === "login" && <Link href="/forgot-password">نسيت كلمة المرور؟</Link>}
      </div>
    </Card>
  );
}
