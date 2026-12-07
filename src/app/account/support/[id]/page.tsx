import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { Card } from "@/components/ui";
import { replyTicket } from "../actions";
export const dynamic = "force-dynamic";
export default async function TicketDetail({params}:{params:Promise<{id:string}>}) {
 const {id}=await params; const ticketId=Number(id); if(!Number.isSafeInteger(ticketId)||ticketId<=0) notFound();
 const {sb,user}=await requireUser();
 const [{data:ticket},{data:messages}]=await Promise.all([
  sb.from("support_tickets").select("id,ticket_no,subject,status,created_at").eq("id",ticketId).eq("user_id",user.id).maybeSingle(),
  sb.from("support_messages").select("id,sender_id,is_staff,is_internal,body,created_at").eq("ticket_id",ticketId).eq("is_internal",false).order("created_at")
 ]);
 if(!ticket) notFound();
 return <div className="space-y-4 py-5" dir="rtl"><header><p className="text-sm text-acc">{ticket.ticket_no}</p><h1 className="text-2xl font-bold">{ticket.subject}</h1><p className="text-sm text-muted">الحالة: {ticket.status}</p></header>
  <section className="space-y-3">{messages?.map(m=><Card key={m.id} className={m.is_staff?"border-acc":""}><p className="mb-2 text-xs text-muted">{m.is_staff?"فريق الدعم":"أنت"} · {new Date(m.created_at).toLocaleString("ar")}</p><p className="whitespace-pre-wrap">{m.body}</p></Card>)}</section>
  {!["resolved","archived"].includes(ticket.status)&&<Card><form action={replyTicket} className="space-y-3"><input type="hidden" name="ticket_id" value={ticketId}/><label className="block text-sm">إضافة رد<textarea name="body" required maxLength={5000} rows={4} className="field mt-1"/></label><button className="rounded-xl bg-acc px-5 py-3 font-bold text-white">إرسال الرد</button></form></Card>}
 </div>;
}
