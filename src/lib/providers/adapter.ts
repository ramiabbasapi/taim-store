import "server-only";

export type ProviderAuth = "none" | "bearer" | "api_key_header" | "basic" | "hmac";
export type ProviderConfig = {
  id: number;
  name: string;
  base_url: string;
  auth_type: ProviderAuth;
  secret_ref: string | null;
  headers_config: Record<string, unknown> | null;
  request_config: Record<string, unknown> | null;
  timeout_ms?: number | null;
};

function safeBase(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:") throw new Error("يرجى استخدام HTTPS لرابط المزود");
  if (url.username || url.password) throw new Error("لا تضع بيانات المصادقة داخل الرابط");
  const host = url.hostname.toLowerCase();
  const allowedHosts = (process.env.PROVIDER_ALLOWED_HOSTS ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!allowedHosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) throw new Error("نطاق المزود غير موجود في PROVIDER_ALLOWED_HOSTS على الخادم");
  if (host === "localhost" || host.endsWith(".localhost") || host === "::1" || host === "127.0.0.1" ||
      /^10\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === "0.0.0.0") {
    throw new Error("عنوان المزود غير مسموح لأسباب أمنية");
  }
  return url;
}

function resolveSecret(ref: string | null): string | null {
  if (!ref) return null;
  if (!/^[A-Z][A-Z0-9_]{2,100}$/.test(ref)) throw new Error("مرجع السر يجب أن يكون اسم متغير بيئة صالحاً");
  const value = process.env[ref];
  if (!value) throw new Error(`متغير البيئة ${ref} غير مضبوط على الخادم`);
  return value;
}

export function providerHeaders(provider: ProviderConfig): Headers {
  const headers = new Headers({ accept: "application/json" });
  const configured = provider.headers_config ?? {};
  for (const [key, value] of Object.entries(configured)) {
    if (key !== "key_header" && typeof value === "string" && !/authorization|api[-_]?key|token|secret/i.test(key)) headers.set(key, value);
  }
  const secret = resolveSecret(provider.secret_ref);
  if (provider.auth_type === "bearer" && secret) headers.set("authorization", `Bearer ${secret}`);
  if (provider.auth_type === "api_key_header" && secret) {
    const keyName = typeof configured.key_header === "string" ? configured.key_header : "X-API-Key";
    headers.set(keyName, secret);
  }
  if (provider.auth_type === "basic" && secret) headers.set("authorization", `Basic ${Buffer.from(secret).toString("base64")}`);
  return headers;
}

export async function callProvider(provider: ProviderConfig, endpoint: string, init: RequestInit = {}) {
  const base = safeBase(provider.base_url);
  if (!endpoint || endpoint.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(endpoint)) throw new Error("مسار API غير صالح");
  const url = new URL(endpoint.replace(/^\//, ""), base.href.endsWith("/") ? base : `${base.href}/`);
  if (url.origin !== base.origin) throw new Error("لا يمكن إرسال الطلب إلى نطاق خارجي مختلف");
  const controller = new AbortController();
  const timeout = Math.min(60000, Math.max(1000, provider.timeout_ms ?? 15000));
  const timer = setTimeout(() => controller.abort(), timeout);
  const started = Date.now();
  try {
    const headers = providerHeaders(provider);
    new Headers(init.headers).forEach((v, k) => headers.set(k, v));
    const response = await fetch(url, { ...init, headers, signal: controller.signal, cache: "no-store", redirect: "error" });
    const text = await response.text();
    let body: unknown = text;
    try { body = text ? JSON.parse(text) : null; } catch { /* المزود قد يعيد نصاً عادياً */ }
    return { ok: response.ok, status: response.status, durationMs: Date.now() - started, body };
  } catch (error) {
    if (controller.signal.aborted) throw new Error("انتهت مهلة الاتصال بالمزود؛ لم يتم اعتبار الطلب فاشلاً أو إعادة إرساله تلقائياً");
    throw error;
  } finally { clearTimeout(timer); }
}

export async function testProvider(provider: ProviderConfig) {
  const cfg = provider.request_config ?? {};
  const test = (cfg.test && typeof cfg.test === "object" ? cfg.test : {}) as { path?: string; method?: string; body?: unknown };
  if (!test.path) throw new Error("حدد test.path ضمن إعدادات المزود قبل الاختبار");
  const method = (test.method ?? "GET").toUpperCase();
  if (!new Set(["GET", "POST"]).has(method)) throw new Error("طريقة اختبار الاتصال يجب أن تكون GET أو POST");
  const result = await callProvider(provider, test.path, {
    method,
    ...(method === "POST" ? { body: JSON.stringify(test.body ?? {}), headers: { "content-type": "application/json" } } : {}),
  });
  if (!result.ok) throw new Error(`أعاد المزود HTTP ${result.status}`);
  return result;
}
