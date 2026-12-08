"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/site-url";

export type DepositState = { error?: string; ok?: string; paymentUrl?: string } | undefined;
export type WithdrawalState = { error?: string; ok?: string } | undefined;
type JsonRecord = Record<string, unknown>;
type AutomaticPaymentProvider = {
  id:number; code:string; base_url:string; active:boolean; auth_type:string; secret_ref:string|null;
  webhook_secret_ref:string|null; headers_config:unknown; request_config:unknown; supports_idempotency:boolean;
};
type AutomaticPaymentMethod = {id:number;currency:string};
type DepositUser = {id:string;email?:string|null};
type ServerSupabase = Awaited<ReturnType<typeof supabaseServer>>;
const isRecord = (value:unknown):value is JsonRecord => typeof value==="object"&&value!==null&&!Array.isArray(value);
const getPath = (source: unknown, path: unknown): unknown => {
  if (typeof path !== "string" || !/^[a-zA-Z0-9_.-]{1,180}$/.test(path)) return undefined;
  return path.split(".").reduce<unknown>((value, key) => value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined, source);
};

function providerHeaders(provider: AutomaticPaymentProvider, config: JsonRecord) {
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
  const configuredHeaders = isRecord(provider.headers_config) ? provider.headers_config : {};
  for (const [key, value] of Object.entries(configuredHeaders)) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(key) || /(?:authorization|host|content-length|cookie|api[-_]?key|token|secret|password)/i.test(key) || typeof value !== "string" || /[\r\n]/.test(value)) throw new Error("ترويسات مزود الدفع غير صالحة");
    headers[key] = value;
  }
  const secretName = provider.secret_ref;
  const secret = secretName ? process.env[secretName] : undefined;
  if (provider.auth_type !== "none" && !secret) throw new Error("بيانات اعتماد مزود الدفع غير مضبوطة في متغيرات الخادم");
  if (provider.auth_type === "bearer" && secret) headers.authorization = `Bearer ${secret}`;
  else if (provider.auth_type === "api_key_header" && secret) {
    const requestConfig = isRecord(provider.request_config) ? provider.request_config : {};
    const name = typeof config.api_key_header === "string" ? config.api_key_header : typeof requestConfig.api_key_header === "string" ? requestConfig.api_key_header : "x-api-key";
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(name) || /^(authorization|host|content-length|cookie)$/i.test(name)) throw new Error("اسم ترويسة API Key غير صالح");
    headers[name] = secret;
  } else if (provider.auth_type === "basic" && secret) headers.authorization = `Basic ${Buffer.from(secret).toString("base64")}`;
  else if (provider.auth_type === "hmac") throw new Error("مصادقة HMAC للطلبات غير مدعومة في هذا الموصل العام؛ استخدم Bearer أو API Key أو Basic");
  return headers;
}

async function submitAutomaticDeposit(sb: ServerSupabase, user: DepositUser, method: AutomaticPaymentMethod, amount: number, idem: string): Promise<DepositState> {
  const admin = supabaseAdmin();
  const { data: methodConfigRow, error: methodConfigError } = await admin.from("topup_methods")
    .select("id,active,payment_mode,provider_id,payment_config").eq("id", method.id).single();
  if (methodConfigError || !methodConfigRow || !methodConfigRow.active || methodConfigRow.payment_mode !== "automatic" || !methodConfigRow.provider_id) return { error: "إعداد طريقة الدفع غير متاح حالياً" };
  const paymentConfig = isRecord(methodConfigRow.payment_config) ? methodConfigRow.payment_config : {};
  const { data: provider, error: providerError } = await admin.from("providers")
    .select("id,code,base_url,active,auth_type,secret_ref,webhook_secret_ref,headers_config,request_config,supports_idempotency")
    .eq("id", methodConfigRow.provider_id).single();
  if (providerError || !provider || !provider.active) return { error: "مزود الدفع غير متاح حالياً" };
  if (!provider.supports_idempotency || !provider.webhook_secret_ref) return { error: "إعدادات الأمان غير مكتملة لدى مزود الدفع؛ تواصل مع الإدارة" };
  const config = paymentConfig;
  const webhook = isRecord(config.webhook) ? config.webhook : null;
  if (!webhook || typeof webhook.signature_header !== "string" || typeof webhook.reference_path !== "string"
      || typeof webhook.status_path !== "string" || typeof webhook.amount_path !== "string"
      || typeof webhook.currency_path !== "string" || typeof webhook.event_id_path !== "string") {
    return { error: "إعداد Webhook الخاص بطريقة الدفع غير مكتمل" };
  }
  const endpoint = config.create_endpoint;
  if (typeof endpoint !== "string" || !endpoint.startsWith("/") || endpoint.startsWith("//")) return { error: "مسار إنشاء الدفع لدى المزود غير صالح" };
  const base = new URL(provider.base_url);
  if (base.protocol !== "https:") return { error: "يجب أن يستخدم مزود الدفع اتصال HTTPS" };
  const url = new URL(endpoint, base);
  if (url.origin !== base.origin) return { error: "مسار الدفع يجب أن يبقى ضمن نطاق المزود" };
  const site = await getSiteUrl();
  const source = { deposit: { amount, currency: method.currency, user_id: user.id, user_email: user.email || "", method_id: method.id, idempotency_key: idem, webhook_url: `${site}/api/webhooks/deposits/${provider.code}` } };
  const payload = structuredClone(isRecord(config.static_body) ? config.static_body : {});
  const fieldMap = isRecord(config.request_fields) ? config.request_fields : {};
  for (const [target, sourcePath] of Object.entries(fieldMap)) {
    if (!/^[a-zA-Z0-9_.-]{1,80}$/.test(target)) throw new Error("اسم حقل طلب الدفع غير صالح");
    const value = getPath(source, sourcePath);
    if (value !== undefined) payload[target] = value;
  }
  if (!Object.keys(payload).length) return { error: "لم يتم ضبط حقول طلب الدفع في إعدادات الطريقة" };
  const headers = providerHeaders(provider, config);
  const idemHeader = typeof config.idempotency_header === "string" ? config.idempotency_header : "Idempotency-Key";
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(idemHeader) || /^(authorization|host|content-length|cookie)$/i.test(idemHeader)) return { error: "ترويسة Idempotency غير صالحة" };
  headers[idemHeader] = idem;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(20000, Math.max(3000, Number(config.timeout_ms) || 12000)));
  let response: Response;
  try {
    response = await fetch(url, { method: config.method === "PUT" ? "PUT" : "POST", headers, body: JSON.stringify(payload), signal: controller.signal, redirect: "error", cache: "no-store" });
  } catch (error) {
    return { error: error instanceof Error && error.name === "AbortError" ? "انتهت مهلة الاتصال. لا تعاود الدفع فوراً؛ تحقق من حالة العملية لدى المزود أولاً." : "تعذر تأكيد نتيجة طلب الدفع. تحقق من المزود قبل إعادة المحاولة." };
  } finally { clearTimeout(timeout); }
  const raw = await response.text();
  let result: unknown;
  try { result = raw ? JSON.parse(raw) : {}; } catch { return { error: "استجابة مزود الدفع ليست JSON صالحاً؛ راجع إعدادات المزود" }; }
  const status = getPath(result, config.response_status_path || "status");
  const successValues = Array.isArray(config.success_values) ? config.success_values.map((v: unknown) => String(v).toLowerCase()) : ["success", "created", "ok"];
  if (!response.ok || !successValues.includes(String(status).toLowerCase())) return { error: `لم يؤكد مزود الدفع إنشاء العملية (HTTP ${response.status}).` };
  const ref = getPath(result, config.response_reference_path || "data.reference");
  const paymentUrl = getPath(result, config.response_payment_url_path || "data.checkout_url");
  if (typeof ref !== "string" && typeof ref !== "number") return { error: "لم يرجع مزود الدفع مرجع العملية المتوقع" };
  if (typeof paymentUrl !== "string") return { error: "لم يرجع مزود الدفع رابط إتمام الدفع المتوقع" };
  let safePaymentUrl: URL;
  try { safePaymentUrl = new URL(paymentUrl); } catch { return { error: "رابط الدفع الذي أعاده المزود غير صالح" }; }
  if (safePaymentUrl.protocol !== "https:" || safePaymentUrl.username || safePaymentUrl.password) return { error: "رابط الدفع يجب أن يكون HTTPS عاماً وآمناً" };
  const { data: topupId, error } = await admin.rpc("submit_automatic_topup", {
    p_user_id: user.id, p_method: method.id, p_amount: amount, p_idem: idem, p_provider_ref: String(ref).slice(0, 200), p_payment_url: safePaymentUrl.toString(),
  });
  if (error) return { error: "أنشأ المزود طلب الدفع لكن تعذر حفظه في المتجر. لا تنشئ طلباً جديداً؛ تواصل مع الدعم مع مرجع المزود." };
  revalidatePath("/account/wallet");
  return { ok: `تم إنشاء طلب الإيداع #${topupId}. أكمل الدفع من الرابط، وسيُضاف الرصيد بعد تأكيد المزود.`, paymentUrl: safePaymentUrl.toString() };
}

export async function submitDeposit(_: DepositState, formData: FormData): Promise<DepositState> {
  const methodId = Number(formData.get("method"));
  const amount = Number(formData.get("amount"));
  const idemRaw = String(formData.get("idempotency_key") || "");
  if (!Number.isSafeInteger(methodId) || methodId < 1 || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) return { error: "تحقق من طريقة الإيداع والمبلغ" };
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/account/wallet");
  const { data: method, error: methodError } = await sb.from("topup_methods")
    .select("id,currency,min_amount,max_amount,payment_mode,account_info,instructions_ar")
    .eq("id", methodId).eq("active", true).single();
  if (methodError || !method) return { error: "وسيلة الدفع غير متاحة حالياً" };
  if (amount < Number(method.min_amount) || (method.max_amount !== null && amount > Number(method.max_amount))) return { error: "المبلغ خارج الحدود المسموحة لهذه الوسيلة" };

  if (method.payment_mode === "automatic") {
    if (!/^[0-9a-f-]{36}$/i.test(idemRaw)) return { error: "انتهت صلاحية نموذج الدفع. حدّث الصفحة وحاول مجدداً." };
    return submitAutomaticDeposit(sb, user, method, amount, idemRaw);
  }

  const txn = String(formData.get("txn") || "").trim();
  if (!/^[A-Za-z0-9-]{6,64}$/.test(txn)) return { error: "رقم التحويل يجب أن يكون من 6 إلى 64 حرفاً أو رقماً" };
  const file = formData.get("proof");
  if (!(file instanceof File) || file.size < 1 || file.size > 5 * 1024 * 1024) return { error: "أرفق صورة أو PDF لإثبات التحويل (حتى 5 ميغابايت)" };
  const allowed = new Map([["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"], ["application/pdf", "pdf"]]);
  const ext = allowed.get(file.type);
  if (!ext) return { error: "نوع الملف غير مدعوم. استخدم JPG أو PNG أو WEBP أو PDF" };
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const startsWith = (...bytes: number[]) => bytes.every((byte, index) => header[index] === byte);
  const isJpeg = startsWith(0xff, 0xd8, 0xff); const isPng = startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  const isWebp = startsWith(0x52, 0x49, 0x46, 0x46) && header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50;
  const isPdf = startsWith(0x25, 0x50, 0x44, 0x46, 0x2d);
  if (!((ext === "jpg" && isJpeg) || (ext === "png" && isPng) || (ext === "webp" && isWebp) || (ext === "pdf" && isPdf))) return { error: "محتوى الملف لا يطابق نوعه. أعد اختيار ملف صحيح." };
  const path = `${user.id}/${randomUUID()}.${ext}`;
  const { error: uploadError } = await sb.storage.from("deposit-proofs").upload(path, file, { contentType: file.type, upsert: false, cacheControl: "3600" });
  if (uploadError) return { error: "تعذّر رفع إثبات التحويل. تحقق من إعدادات Storage ثم حاول مجدداً." };
  const idem = createHash("sha256").update(`${user.id}:${methodId}:${txn.toUpperCase()}`).digest("hex");
  const { data, error } = await sb.rpc("submit_topup_v2", { p_method: methodId, p_txn: txn, p_amount: amount, p_currency: method.currency, p_image: path, p_idem: idem });
  if (error) {
    await sb.storage.from("deposit-proofs").remove([path]);
    const known: Record<string, string> = { DUP_TXN_OR_IDEMPOTENCY: "رقم التحويل مستخدم مسبقاً أو تم إرسال الطلب سابقاً", CURRENCY_MISMATCH: "العملة لا تطابق عملة وسيلة الدفع", AUTOMATIC_PROVIDER_NOT_CONFIGURED: "هذه الوسيلة الآلية غير مهيأة حالياً", TOO_MANY_PENDING: "لديك خمسة طلبات إيداع قيد المراجعة بالفعل", EXCHANGE_RATE_MISSING: "سعر الصرف غير مضبوط حالياً", BAD_AMOUNT: "المبلغ خارج الحدود المسموحة لهذه الوسيلة", PROOF_REQUIRED: "إثبات التحويل مطلوب" };
    const code = error.message.match(/[A-Z_]{4,}/)?.[0] ?? "";
    return { error: known[code] ?? "تعذّر تسجيل طلب الإيداع. تحقق من البيانات وحاول مجدداً." };
  }
  revalidatePath("/account/wallet");
  return { ok: `تم تسجيل طلب الإيداع رقم #${data} وهو بانتظار مراجعة الإدارة.` };
}

export async function requestWithdrawal(_: WithdrawalState, formData: FormData): Promise<WithdrawalState> {
  const amountText = String(formData.get("amount") || "").trim();
  const method = String(formData.get("method") || "").trim();
  const account = String(formData.get("account") || "").trim();
  const amount = Number(amountText);
  if (!/^(?:\d+)(?:\.\d{1,3})?$/.test(amountText) || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000) {
    return { error: "أدخل مبلغاً صحيحاً حتى ثلاث منازل عشرية" };
  }
  if (method.length < 2 || method.length > 80 || account.length < 3 || account.length > 300) {
    return { error: "تحقق من طريقة الاستلام وبيانات الحساب" };
  }

  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect("/login?next=/account/wallet");
  const { data, error } = await sb.rpc("request_withdrawal", {
    p_amount: amount,
    p_method: method,
    p_account: account,
  });
  if (error) {
    const code = error.message.match(/[A-Z_]{4,}/)?.[0] ?? "";
    const messages: Record<string, string> = {
      BAD_AMOUNT: "المبلغ خارج الحدود المسموحة",
      BAD_PAYOUT_DETAILS: "بيانات الاستلام غير صالحة",
      LOW_BALANCE: "رصيد المحفظة غير كافٍ",
      TOO_MANY_PENDING: "لديك بالفعل ثلاثة طلبات سحب معلقة",
      BANNED: "تعذر تنفيذ الطلب على هذا الحساب",
    };
    return { error: messages[code] ?? "تعذر إرسال طلب السحب. حاول مجدداً أو تواصل مع الدعم." };
  }
  revalidatePath("/account/wallet");
  return { ok: `تم إرسال طلب السحب #${data} للمراجعة. سيظهر تحديث الحالة في سجل السحوبات.` };
}
