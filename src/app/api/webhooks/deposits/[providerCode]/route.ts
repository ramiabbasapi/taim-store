import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

const MAX_WEBHOOK_BYTES = 64_000;
type DepositMethod = {id:number;payment_config:unknown};
type DepositProvider = {id:number;code:string;active:boolean;webhook_secret_ref:string|null};
type WebhookConfig = Record<string,unknown>;

function pathValue(source: unknown, path: unknown): unknown {
  if (typeof path !== "string" || !/^[a-zA-Z0-9_.-]{1,180}$/.test(path)) return undefined;
  return path.split(".").reduce<unknown>((value, key) => value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined, source);
}
async function readLimitedBody(request: NextRequest): Promise<Uint8Array | "too_large" | "invalid_length"> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) return "invalid_length";
    if (Number(contentLength) > MAX_WEBHOOK_BYTES) return "too_large";
  }

  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_WEBHOOK_BYTES) {
      await reader.cancel();
      return "too_large";
    }
    chunks.push(value);
  }

  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

function signatureMatches(raw: Uint8Array, provided: string | null, secret: string): boolean {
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
  const raw = await readLimitedBody(request);
  if (raw === "too_large") return NextResponse.json({ error: "payload_too_large" }, { status: 413 });
  if (raw === "invalid_length") return NextResponse.json({ error: "invalid_content_length" }, { status: 400 });
  let body: unknown;
  try { body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw)); } catch { return NextResponse.json({ error: "invalid_json" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: provider, error: providerError } = await admin.from("providers")
    .select("id,code,active,webhook_secret_ref").eq("code", providerCode).single();
  const providerRow = provider as DepositProvider | null;
  if (providerError || !providerRow || !providerRow.active || !providerRow.webhook_secret_ref) return NextResponse.json({ error: "provider_not_configured" }, { status: 404 });
  const secret = process.env[providerRow.webhook_secret_ref];
  if (!secret) return NextResponse.json({ error: "webhook_secret_missing" }, { status: 503 });
  const { data: methods, error: methodsError } = await admin.from("topup_methods")
    .select("id,payment_config").eq("provider_id", providerRow.id).eq("payment_mode", "automatic").eq("active", true);
  if (methodsError || !methods?.length) return NextResponse.json({ error: "payment_method_not_configured" }, { status: 404 });

  const methodRows = methods as DepositMethod[];
  let selected: WebhookConfig | null = null;
  let selectedReference: string | null = null;
  for (const method of methodRows) {
    const config = method.payment_config && typeof method.payment_config === "object" && !Array.isArray(method.payment_config)
      ? method.payment_config as Record<string, unknown> : {};
    const webhookValue = config.webhook;
    const webhook = webhookValue && typeof webhookValue === "object" && !Array.isArray(webhookValue)
      ? webhookValue as WebhookConfig : null;
    if (!webhook || typeof webhook.signature_header !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(webhook.signature_header)) continue;
    const signature = request.headers.get(webhook.signature_header);
    if (!signatureMatches(raw, signature, secret)) continue;
    const candidateReference = pathValue(body, webhook.reference_path);
    if (typeof candidateReference !== "string" && typeof candidateReference !== "number") continue;
    const { data: matchingTopup } = await admin.from("topups").select("id")
      .eq("provider_id", providerRow.id).eq("provider_ref", String(candidateReference).slice(0, 200)).maybeSingle();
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
    p_provider_id: providerRow.id, p_provider_ref: reference, p_event_id: String(eventId).slice(0, 200), p_amount: amount, p_currency: currency.toUpperCase(),
  });
  if (error) {
    const known = ["TOPUP_NOT_FOUND", "TOPUP_NOT_PENDING", "PAYMENT_AMOUNT_MISMATCH", "TOPUP_LEDGER_EXISTS"];
    const code = known.find((candidate) => error.message.includes(candidate));
    return NextResponse.json({ error: code || "settlement_failed" }, { status: code ? 409 : 500 });
  }
  return NextResponse.json({ received: true, settled: true, topup_id: topupId });
}
