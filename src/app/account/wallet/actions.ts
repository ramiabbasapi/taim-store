"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { supabaseServer } from "@/lib/supabase/server";

export type DepositState = { error?: string; ok?: string } | undefined;

export async function submitDeposit(_: DepositState, formData: FormData): Promise<DepositState> {
  const parsed = z.object({
    method: z.coerce.number().int().positive(),
    txn: z.string().trim().regex(/^[A-Za-z0-9-]{6,64}$/, "رقم التحويل يجب أن يكون من 6 إلى 64 حرفاً أو رقماً"),
    amount: z.coerce.number().positive().max(1_000_000_000),
  }).safeParse({
    method: formData.get("method"), txn: formData.get("txn"),
    amount: formData.get("amount"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "تحقق من البيانات" };

  const file = formData.get("proof");
  if (!(file instanceof File) || file.size < 1 || file.size > 5 * 1024 * 1024) {
    return { error: "أرفق صورة أو PDF لإثبات التحويل (حتى 5 ميغابايت)" };
  }
  const allowed = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"], ["application/pdf", "pdf"]]);
  const ext = allowed.get(file.type);
  if (!ext) return { error: "نوع الملف غير مدعوم. استخدم JPG أو PNG أو WEBP أو PDF" };
  // Do not trust the browser-provided MIME type alone; verify the uploaded file signature.
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const startsWith = (...bytes: number[]) => bytes.every((byte, index) => header[index] === byte);
  const isJpeg = startsWith(0xff, 0xd8, 0xff);
  const isPng = startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  const isWebp = startsWith(0x52, 0x49, 0x46, 0x46) &&
    header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50;
  const isPdf = startsWith(0x25, 0x50, 0x44, 0x46, 0x2d);
  const signatureMatches = (ext === "jpg" && isJpeg) || (ext === "png" && isPng) ||
    (ext === "webp" && isWebp) || (ext === "pdf" && isPdf);
  if (!signatureMatches) return { error: "محتوى الملف لا يطابق نوعه. أعد اختيار ملف صحيح." };

  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/account/wallet");

  const { data: method, error: methodError } = await sb.from("topup_methods")
    .select("id,currency,payment_mode").eq("id", parsed.data.method).eq("active", true).single();
  if (methodError || !method) return { error: "وسيلة الدفع غير متاحة حالياً" };
  if (method.payment_mode !== "manual") return { error: "هذه الوسيلة الآلية غير مهيأة حالياً" };

  const path = `${user.id}/${randomUUID()}.${ext}`;
  const { error: uploadError } = await sb.storage.from("deposit-proofs").upload(path, file, {
    contentType: file.type, upsert: false, cacheControl: "3600",
  });
  if (uploadError) return { error: "تعذّر رفع إثبات التحويل. تحقق من إعدادات Storage ثم حاول مجدداً." };

  const idem = createHash("sha256").update(`${user.id}:${parsed.data.method}:${parsed.data.txn.toUpperCase()}`).digest("hex");
  const { data, error } = await sb.rpc("submit_topup_v2", {
    p_method: parsed.data.method,
    p_txn: parsed.data.txn,
    p_amount: parsed.data.amount,
    p_currency: method.currency,
    p_image: path,
    p_idem: idem,
  });
  if (error) {
    await sb.storage.from("deposit-proofs").remove([path]);
    const known: Record<string, string> = {
      DUP_TXN_OR_IDEMPOTENCY: "رقم التحويل مستخدم مسبقاً أو تم إرسال الطلب سابقاً",
      CURRENCY_MISMATCH: "العملة لا تطابق عملة وسيلة الدفع",
      AUTOMATIC_PROVIDER_NOT_CONFIGURED: "هذه الوسيلة الآلية غير مهيأة حالياً. اختر وسيلة يدوية",
      TOO_MANY_PENDING: "لديك خمسة طلبات إيداع قيد المراجعة بالفعل",
      EXCHANGE_RATE_MISSING: "سعر الصرف غير مضبوط حالياً",
      BAD_AMOUNT: "المبلغ خارج الحدود المسموحة لهذه الوسيلة",
      PROOF_REQUIRED: "إثبات التحويل مطلوب",
    };
    const code = error.message.match(/[A-Z_]{4,}/)?.[0] ?? "";
    return { error: known[code] ?? "تعذّر تسجيل طلب الإيداع. تحقق من البيانات وحاول مجدداً." };
  }
  revalidatePath("/account/wallet");
  return { ok: `تم تسجيل طلب الإيداع رقم #${data} وهو بانتظار مراجعة الإدارة.` };
}
