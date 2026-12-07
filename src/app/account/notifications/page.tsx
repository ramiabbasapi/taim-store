import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { Card, Empty } from "@/components/ui";
import { markRead } from "./actions";
export const dynamic="force-dynamic";
export default async function Notifications(){const {sb}=await requireUser();const {data,error}=await sb.from("notifications").select("id,kind,title_ar,body_ar,link,read_at,created_at").order("created_at",{ascending:false}).limit(60);
return <div className="space-y-4 py-5" dir="rtl"><h1 className="text-2xl font-bold">الإشعارات</h1>{error?<Empty title="تعذر تحميل الإشعارات"/>:!data?.length?<Empty title="لا توجد إشعارات"/>:data.map(n=><Card key={n.id} className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1"><p className="font-bold">{n.title_ar}</p><p className="mt-1 text-sm text-muted">{n.body_ar}</p><p className="mt-2 text-xs text-muted">{new Date(n.created_at).toLocaleString("ar")}</p>{n.link&&<Link className="mt-2 inline-block text-sm text-acc" href={n.link}>فتح</Link>}</div>{!n.read_at&&<form action={markRead}><input type="hidden" name="id" value={n.id}/><button className="whitespace-nowrap rounded-lg border border-line px-3 py-2 text-xs">تحديد كمقروء</button></form>}</Card>)}</div>}
