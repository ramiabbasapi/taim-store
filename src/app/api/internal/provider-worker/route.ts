import { supabaseAdmin } from "@/lib/supabase/admin";
import { callProvider, type ProviderConfig } from "@/lib/providers/adapter";

export const runtime = "nodejs";
export const maxDuration = 60;

function atPath(value: unknown, path: string | undefined): unknown {
  if (!path) return undefined;
  return path.split(".").reduce<unknown>((v, k) => v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined, value);
}

export async function POST(req: Request) {
  const secret = process.env.PROVIDER_WORKER_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "unauthorized" }, { status: 401 });
  const admin = supabaseAdmin();
  const { data: jobs, error } = await admin.rpc("claim_provider_jobs", { p_limit: 5 });
  if (error) return Response.json({ error: "queue_unavailable" }, { status: 500 });
  const results: { id: number; status: string }[] = [];
  for (const job of jobs ?? []) {
    try {
      const snapshot = job.request_snapshot as Record<string, unknown> | null;
      const providerProductId = snapshot?.provider_product_id;
      if (typeof providerProductId !== "number") throw new Error("لم يتم ربط المنتج بمعرف خدمة مزود صالح");
      const [{ data: provider }, { data: order }, { data: service }] = await Promise.all([
        admin.from("providers").select("id,name,base_url,auth_type,secret_ref,headers_config,request_config,response_config,timeout_ms,active").eq("id", job.provider_id).single(),
        admin.from("orders").select("id,target,qty,product_id,status,provider_ref").eq("id", job.order_id).single(),
        admin.from("provider_products").select("external_sku,external_name").eq("id", providerProductId).single(),
      ]);
      if (!provider || !order || !service || !provider.active) throw new Error("بيانات المزود أو الخدمة غير مكتملة أو المزود معطل");
      const config = provider.request_config ?? {};
      const orderConfig = (config.order && typeof config.order === "object" ? config.order : {}) as { path?: string; method?: string; mapping?: Record<string, string> };
      if (!orderConfig.path) throw new Error("لم يتم إعداد request_config.order.path");
      const source: Record<string, unknown> = {
        order_id: order.id, target: order.target, quantity: order.qty,
        external_sku: service.external_sku, idempotency_key: job.idempotency_key,
      };
      const payload: Record<string, unknown> = {};
      const mapping = orderConfig.mapping ?? { service: "external_sku", user_id: "target", quantity: "quantity", reference: "idempotency_key" };
      for (const [outKey, sourceKey] of Object.entries(mapping)) {
        if (!(sourceKey in source)) throw new Error(`مصدر mapping غير معروف: ${sourceKey}`);
        payload[outKey] = source[sourceKey];
      }
      const method = (orderConfig.method ?? "POST").toUpperCase();
      if (!new Set(["GET", "POST"]).has(method)) throw new Error("طريقة إرسال الطلب غير مدعومة");
      const providerConfig = provider as ProviderConfig;
      const result = await callProvider(providerConfig, orderConfig.path, {
        method,
        ...(method === "POST" ? { body: JSON.stringify(payload), headers: { "content-type": "application/json" } } : {}),
      });
      if (!result.ok) throw new Error(`HTTP ${result.status} من المزود`);
      const responseConfig = provider.response_config ?? {};
      const externalId = atPath(result.body, typeof responseConfig.order_id_path === "string" ? responseConfig.order_id_path : undefined);
      await admin.from("provider_jobs").update({
        status: "processing", external_order_id: externalId == null ? null : String(externalId),
        request_snapshot: { payload }, response_snapshot: { status: result.status, body: result.body },
        last_error: null, locked_at: null, updated_at: new Date().toISOString(),
      }).eq("id", job.id);
      await admin.from("orders").update({ status: "sending", provider_ref: externalId == null ? null : String(externalId), updated_at: new Date().toISOString() }).eq("id", order.id);
      await admin.from("provider_logs").insert({ provider_id: provider.id, order_id: order.id, action: "place_order", ok: true, http_status: result.status, duration_ms: result.durationMs, request_summary: { payload_keys: Object.keys(payload) }, response_summary: { external_order_id: externalId ?? null } });
      results.push({ id: job.id, status: "processing" });
    } catch (e) {
      const message = e instanceof Error ? e.message : "تعذر إرسال الطلب";
      // فشل/Timeout لا يعني أن المزود لم ينفذ الطلب؛ نوقف الإعادة الآلية ونطلب مراجعة الحالة.
      await admin.from("provider_jobs").update({ status: "unknown", last_error: message, locked_at: null, updated_at: new Date().toISOString() }).eq("id", job.id);
      await admin.from("orders").update({ status: "processing", last_error: message, updated_at: new Date().toISOString() }).eq("id", job.order_id);
      await admin.from("provider_logs").insert({ provider_id: job.provider_id, order_id: job.order_id, action: "place_order", ok: false, request_summary: {}, response_summary: {}, error: message });
      results.push({ id: job.id, status: "unknown" });
    }
  }
  return Response.json({ processed: results.length, results });
}
