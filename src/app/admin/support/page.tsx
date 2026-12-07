import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
export const dynamic="force-dynamic";
const labels:Record<string,string>={open:"مفتوحة",in_progress:"قيد المعالجة",waiting_user:"بانتظار العميل",resolved:"محلولة",archived:"مؤرشفة"};
export default async function AdminSupport(){const {sb}=await requirePermission("support.view");const {data,error}=await sb.from("support_tickets").select("id,ticket_no,subject,category,status,priority,user_id,assigned_to,created_at,last_message_at").order("last_message_at",{ascending:false,nullsFirst:false}).limit(100);
return <div className="space-y-4 py-5" dir="rtl"><header><p className="text-sm text-acc">TAIM STORE / ADMIN</p><h1 className="text-3xl font-bold">إدارة تذاكر الدعم</h1></header>{error?<Empty title="تعذر تحميل التذاكر؛ تحقق من Migration 009"/>:!data?.length?<Empty title="لا توجد تذاكر"/>:data.map(t=><Link key={t.id} href={`/admin/support/${t.id}`}><Card className="flex flex-wrap justify-between gap-3"><div><b>{t.ticket_no||`#${t.id}`} · {t.subject}</b><p className="text-xs text-muted">العميل: {t.user_id} · {t.category} · {t.priority}</p></div><span className="text-sm text-acc">{labels[t.status]||t.status}</span></Card></Link>)}</div>}
