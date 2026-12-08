"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";

export async function createTicket(formData: FormData) {
  const { sb } = await requireUser();
  const subject = String(formData.get("subject") || "").trim();
  const category = String(formData.get("category") || "general");
  const body = String(formData.get("body") || "").trim();
  const orderRaw = String(formData.get("order_id") || "").trim();
  const order = orderRaw ? Number(orderRaw) : null;
  if (order !== null && (!Number.isSafeInteger(order) || order <= 0)) throw new Error("رقم الطلب غير صالح");
  const { data, error } = await sb.rpc("create_support_ticket", {
    p_subject: subject, p_category: category, p_body: body, p_order: order,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/account/support");
  redirect(`/account/support/${data}`);
}

export async function replyTicket(formData: FormData) {
  const { sb } = await requireUser();
  const ticket = Number(formData.get("ticket_id"));
  const body = String(formData.get("body") || "").trim();
  if (!Number.isSafeInteger(ticket) || ticket <= 0 || !body || body.length > 5000) throw new Error("بيانات الرد غير صالحة");
  const { error } = await sb.rpc("reply_support_ticket", { p_ticket: ticket, p_body: body, p_internal: false });
  if (error) throw new Error(error.message);
  revalidatePath(`/account/support/${ticket}`);
  redirect(`/account/support/${ticket}`);
}
