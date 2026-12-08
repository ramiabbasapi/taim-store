import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

function pathValue(source: unknown, path: unknown): unknown {
  if (typeof path !== "string" || !/^[a-zA-Z0-9_.-]{1,180}$/.test(path)) return undefined;
  return path.split(".").reduce<unknown>((value, key) => value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined, source);
}
function signatureMatches(raw: string, provided: string | null, secret: string): boolean {
  if (!provided) return false;
  const normalized = provided.startsWith("sha256=") ? provided.slice(7) : provided;
  const expected = createHmac("sha256", secret).update(raw).digest("hex");
  if (!/^[a-f0-9]{64}$/i.test(normalized)) return false;
  const a = Buffer.from(expected, "hex"); const b = Buffer.from(normalized, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ providerCode: string }> }) {
  const { providerCode } = await params;
  if (!/^[a-z0-9_]{2,30}$/.test(providerCode)) return NextResponse.json({ error: "invalid_provider" }, { status: 400 });
  const raw = await request.text();
  if (raw.length > 64_000) return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: provider, error: providerError } = await admin.from("providers")
    .select("id,code,active,webhook_secret_ref").eq("code", providerCode).single();
  if (providerError || !provider || !provider.active || !provider.webhook_secret_ref) return NextResponse.json({ error: "provider_not_configured" }, { status: 404 });
  const secret = process.env[provider.webhook_secret_ref];
  if (!secret) return NextResponse.json({ error: "webhook_secret_missing" }, { status: 503 });
  const { data: methods, error: methodsError } = await admin.from("topup_methods")
    .select("id,payment_config").eq("provider_id", provider.id).eq("payment_mode", "automatic").eq("active", true);
  if (methodsError || !methods?.length) return NextResponse.json({ error: "payment_method_not_configured" }, { status: 404 });

  let selected: any = null;
  let selectedReference: string | null = null;
  for (const method of methods) {
    const webhook = (method.payment_config as any)?.webhook;
    if (!webhook || typeof webhook.signature_header !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(webhook.signature_header)) continue;
    const signature = request.headers.get(webhook.signature_header);
    if (!signatureMatches(raw, signature, secret)) continue;
    const candidateReference = pathValue(body, webhook.reference_path);
    if (typeof candidateReference !== "string" && typeof candidateReference !== "number") continue;
    const { data: matchingTopup } = await admin.from("topups").select("id")
      .eq("provider_id", provider.id).eq("provider_ref", String(candidateReference).slice(0, 200)).maybeSingle();
    if (matchingTopup) { selected = webhook; selectedReference = String(candidateReference).slice(0, 200); break; }
  }
  if (!selected || !selectedReference) return NextResponse.json({ error: "invalid_signature_or_reference" }, { status: 401 });

  const eventId = pathValue(body, selected.event_id_path);
  const reference = selectedReference;
  const status = pathValue(body, selected.status_path);
  const amount = Number(pathValue(body, selected.amount_path));
  const currency = pathValue(body, selected.currency_path);
  const successValues = Array.isArray(selected.success_values) ? selected.success_values.map((v: unknown) => String(v).toLowerCase()) : ["paid", "completed", "success"];
  if (!successValues.includes(String(status).toLowerCase())) return NextResponse.json({ received: true, ignored: true });
  if ((typeof eventId !== "string" && typeof eventId !== "number") || (typeof reference !== "string" && typeof reference !== "number") || !Number.isFinite(amount) || typeof currency !== "string") {
    return NextResponse.json({ error: "invalid_event_fields" }, { status: 400 });
  }
  const { data: topupId, error } = await admin.rpc("complete_automatic_topup", {
    p_provider_id: provider.id, p_provider_ref: reference, p_event_id: String(eventId).slice(0, 200), p_amount: amount, p_currency: currency.toUpperCase(),
  });
  if (error) {
    const known = ["TOPUP_NOT_FOUND", "TOPUP_NOT_PENDING", "PAYMENT_AMOUNT_MISMATCH", "TOPUP_LEDGER_EXISTS"];
    const code = known.find((candidate) => error.message.includes(candidate));
    return NextResponse.json({ error: code || "settlement_failed" }, { status: code ? 409 : 500 });
  }
  return NextResponse.json({ received: true, settled: true, topup_id: topupId });
}
