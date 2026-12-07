import type { Metadata } from "next";
import Link from "next/link";
import { AuthForm } from "@/components/AuthForm";
import { supabaseServer } from "@/lib/supabase/server";
import { updatePassword } from "../actions";

export const metadata: Metadata = { title: "كلمة مرور جديدة | TAIM STORE" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  // لا جلسة = لم يأتِ المستخدم من رابط الاستعادة (أو انتهت صلاحيته)
  if (!user)
    return (
      <div>
        <h1 className="au-h"><span className="au-emoji" aria-hidden="true">⏳</span>انتهت صلاحية الرابط</h1>
        <p className="au-p">روابط الاستعادة تعمل لفترة قصيرة ولمرة واحدة. اطلب رابطاً جديداً وسنرسله لك.</p>
        <Link href="/forgot-password" className="au-btn">طلب رابط جديد</Link>
      </div>
    );
  return <AuthForm mode="reset" action={updatePassword} />;
}
