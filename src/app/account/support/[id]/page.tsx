import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/shop/PageHead";
import { fmtDateTime } from "@/components/shop/format";
import { TICKET_STATUS } from "@/components/shop/ticket-status";
import { replyTicket } from "../actions";

export const dynamic = "force-dynamic";

export default async function TicketDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isSafeInteger(ticketId) || ticketId <= 0) notFound();
  const { sb, user } = await requireUser();
  const [{ data: ticket }, { data: messages }] = await Promise.all([
    sb.from("support_tickets").select("id,ticket_no,subject,status,created_at").eq("id", ticketId).eq("user_id", user.id).maybeSingle(),
    sb.from("support_messages").select("id,sender_id,is_staff,is_internal,body,created_at").eq("ticket_id", ticketId).eq("is_internal", false).order("created_at"),
  ]);
  if (!ticket) notFound();
  const [label, cls] = TICKET_STATUS[ticket.status] ?? [ticket.status, ""];
  const closed = ["resolved", "archived"].includes(ticket.status);
  return (
    <div>
      <PageHead title={`${ticket.ticket_no || `#${ticket.id}`} · ${ticket.subject}`} icon="headset" back="/account/support" />
      <p style={{ margin: "-6px 0 16px" }}><span className={`st ${cls}`}>{label}</span></p>
      <div className="chat">
        {messages?.map((m) => <div key={m.id} className={`bubble${m.is_staff ? " staff" : ""}`}><small>{m.is_staff ? "فريق الدعم" : "أنت"} · {fmtDateTime(m.created_at)}</small>{m.body}</div>)}
      </div>
      {!closed && (
        <div className="panel">
          <form action={replyTicket} className="stack">
            <input type="hidden" name="ticket_id" value={ticketId} />
            <label>إضافة رد<textarea name="body" required maxLength={5000} rows={4} className="field" /></label>
            <button className="btn-solid">إرسال الرد</button>
          </form>
        </div>
      )}
    </div>
  );
}
