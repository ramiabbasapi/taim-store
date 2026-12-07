"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { testProvider, type ProviderConfig } from "@/lib/providers/adapter";

const schema = z.object({
  name: z.string().trim().min(2).max(100),
  code: z.string().trim().regex(/^[a-z0-9_]{2,30}$/),
  base_url: z.string().url().max(500),
  auth_type: z.enum(["none", "bearer", "api_key_header", "basic"]),
  secret_ref: z.string().trim().regex(/^[A-Z][A-Z0-9_]{2,100}$/).or(z.literal("")),
  timeout_ms: z.coerce.number().int().min(1000).max(60000),
  test_path: z.string().trim().min(1).max(250),
  test_method: z.enum(["GET", "POST"]),
});

export async function createProvider(formData: FormData): Promise<void> {
  await requirePermission("providers.manage");
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) redirect(`/admin/providers?error=${encodeURIComponent(parsed.error.issues[0]?.message ?? "تحقق من البيانات")}`);
  let validUrl = false;
  try { const u = new URL(parsed.data.base_url); validUrl = u.protocol === "https:" && !u.username && !u.password; } catch { validUrl = false; }
  if (!validUrl) redirect(`/admin/providers?error=${encodeURIComponent("يجب استخدام رابط HTTPS صالح دون بيانات اعتماد مضمّنة")}`);
  const admin = supabaseAdmin();
  const { error } = await admin.from("providers").insert({
    name: parsed.data.name, code: parsed.data.code, base_url: parsed.data.base_url.replace(/\/$/, ""),
    auth_type: parsed.data.auth_type, secret_ref: parsed.data.secret_ref || null,
    timeout_ms: parsed.data.timeout_ms, active: false, mode: "sandbox",
    request_config: { test: { path: parsed.data.test_path, method: parsed.data.test_method } },
    connection_status: "untested",
  });
  if (error) redirect(`/admin/providers?error=${encodeURIComponent(error.code === "23505" ? "رمز المزود مستخدم مسبقاً" : "تعذّر حفظ المزود")}`);
  revalidatePath("/admin/providers");
  redirect("/admin/providers?created=1");
}

export async function runProviderTest(idRaw: number) {
  await requirePermission("providers.manage");
  if (!Number.isSafeInteger(idRaw) || idRaw <= 0) return { error: "معرّف مزود غير صالح" };
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("providers")
    .select("id,name,base_url,auth_type,secret_ref,headers_config,request_config,timeout_ms")
    .eq("id", idRaw).single();
  if (error || !data) return { error: "المزود غير موجود" };
  let result: { status: number; durationMs: number } | null = null;
  let failure: string | null = null;
  try {
    const r = await testProvider(data as ProviderConfig);
    result = { status: r.status, durationMs: r.durationMs };
  } catch (e) { failure = e instanceof Error ? e.message : "فشل الاتصال"; }
  await admin.from("providers").update({
    connection_status: failure ? "failed" : "ok", last_checked_at: new Date().toISOString(), last_error: failure,
  }).eq("id", idRaw);
  await admin.from("provider_logs").insert({
    provider_id: idRaw, action: "test_connection", ok: !failure,
    http_status: result?.status ?? null, duration_ms: result?.durationMs ?? null,
    request_summary: { test: true }, response_summary: {}, error: failure,
  });
  revalidatePath("/admin/providers");
  return failure ? { error: failure } : { ok: `الاتصال ناجح — HTTP ${result?.status} — ${result?.durationMs}ms` };
}

export async function setProviderActive(idRaw: number, active: boolean) {
  await requirePermission("providers.manage");
  if (!Number.isSafeInteger(idRaw) || idRaw <= 0 || typeof active !== "boolean") return { error: "بيانات غير صالحة" };
  const admin = supabaseAdmin();
  const { data: provider, error: readError } = await admin.from("providers").select("id,connection_status").eq("id", idRaw).single();
  if (readError || !provider) return { error: "المزود غير موجود" };
  if (active && provider.connection_status !== "ok") return { error: "اختبر اتصال المزود بنجاح قبل تفعيله" };
  const { error } = await admin.from("providers").update({ active }).eq("id", idRaw);
  if (error) return { error: "تعذر تحديث حالة المزود" };
  revalidatePath("/admin/providers");
  return { ok: active ? "تم تفعيل المزود" : "تم إيقاف المزود" };
}
