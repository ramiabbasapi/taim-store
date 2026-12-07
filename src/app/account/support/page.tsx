import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { createTicket } from "./actions";
export const dynamic = "force-dynamic";
const status: Record<string,string> = { open:"مفتوحة", in_progress:"قيد المعالجة", waiting_user:"بانتظارك", resolved:"تم الحل", archived:"مؤرشفة" };
export default async function SupportHome() {
 const { sb } = await requireUser();
 const { data, error } = await sb.from("support_tickets").select("id,ticket_no,subject,category,status,priority,created_at,last_message_at").order("created_at",{ascending:false}).limit(50);
 return <div className="space-y-5 py-5" dir="rtl">
  <header><p className="text-sm font-semibold text-acc">TAIM STORE / SUPPORT</p><h1 className="text-3xl font-bold">الدعم الفني</h1><p className="mt-1 text-sm text-muted">افتح تذكرة وتابع المحادثة مع فريق الدعم.</p></header>
  <Card><h2 className="text-xl font-bold">فتح تذكرة جديدة</h2><form action={createTicket} className="mt-4 grid gap-3">
   <label className="text-sm">عنوان المشكلة<input name="subject" required minLength={3} maxLength={200} className="field mt-1"/></label>
   <label className="text-sm">التصنيف<select name="category" className="field mt-1"><option value="general">عام</option><option value="order">طلب</option><option value="payment">دفع</option><option value="wallet">المحفظة</option><option value="account">الحساب</option><option value="technical">مشكلة تقنية</option></select></label>
   <label className="text-sm">رقم الطلب (اختياري)<input name="order_id" type="number" min="1" className="field mt-1"/></label>
   <label className="text-sm">شرح المشكلة<textarea name="body" required minLength={1} maxLength={5000} rows={4} className="field mt-1"/></label>
   <button className="rounded-xl bg-acc px-5 py-3 font-bold text-white">إرسال التذكرة</button>
  </form></Card>
  <section className="space-y-3"><h2 className="text-xl font-bold">تذاكري السابقة</h2>{error ? <Empty title="تعذر تحميل التذاكر؛ تحقق من Migration 009"/> : !data?.length ? <Empty title="لا توجد تذاكر حالياً"/> : data.map(t=><Link key={t.id} href={`/account/support/${t.id}`}><Card className="flex items-center justify-between gap-3"><div><b>{t.ticket_no || `#${t.id}`} · {t.subject}</b><p className="text-xs text-muted">{new Date(t.created_at).toLocaleString("ar")}</p></div><span className="text-sm text-acc">{status[t.status] || t.status}</span></Card></Link>)}</section>
 </div>;
}
