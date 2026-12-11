import { assertSafeProviderBaseUrl } from './provider-url.mjs';

const API_ROOT = '/api/fastapi';
const SAFE_FIELD = /^[a-zA-Z0-9_.-]{1,80}$/;

function readPath(source, path) {
  if (typeof path !== 'string' || !/^[a-zA-Z0-9_.-]{1,180}$/.test(path) || /(^|\.)(?:__proto__|constructor|prototype)(\.|$)/.test(path)) return undefined;
  return path.split('.').reduce((value, key) => value == null ? undefined : value[key], source);
}

function token(provider) {
  const name = provider.secret_ref;
  if (typeof name !== 'string' || !/^[A-Z][A-Z0-9_]{2,100}$/.test(name)) throw new Error('MEGA API token environment variable is not configured');
  const value = process.env[name];
  if (!value) throw new Error(`Missing provider credential environment variable: ${name}`);
  return value;
}

function apiUrl(provider, path) {
  const base = assertSafeProviderBaseUrl(provider.base_url, { allowHttpLocal: false });
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new Error('MEGA endpoint escaped configured base URL');
  return url;
}

async function request(provider, path, query = {}) {
  const url = apiUrl(provider, path);
  for (const [key, value] of Object.entries(query)) {
    if (!SAFE_FIELD.test(key) || value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json', apiToken: token(provider) },
      signal: controller.signal,
      redirect: 'error',
    });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: 'Invalid JSON response' }; }
    return { response, data, durationMs: Date.now() - started, queryKeys: [...url.searchParams.keys()] };
  } catch (error) {
    return { networkError: error?.name === 'AbortError' ? 'MEGA API request timed out' : 'MEGA API network request failed', durationMs: Date.now() - started, queryKeys: [...url.searchParams.keys()] };
  } finally {
    clearTimeout(timer);
  }
}

function dynamicQuery(order, product) {
  const recipient = order.recipient && typeof order.recipient === 'object' ? order.recipient : {};
  const dynamic = order.dynamic_fields && typeof order.dynamic_fields === 'object' ? order.dynamic_fields : {};
  const values = { ...dynamic, ...recipient };
  const definitions = [
    ...(Array.isArray(product?.required_fields) ? product.required_fields : []),
    ...(Array.isArray(product?.optional_fields) ? product.optional_fields : []),
  ];
  const result = {};
  for (const definition of definitions) {
    if (!definition || typeof definition.key !== 'string' || !SAFE_FIELD.test(definition.key)) continue;
    const key = definition.key;
    const value = key === 'target' ? order.target : values[key];
    if (value !== undefined && value !== null && value !== '') result[key] = value;
  }
  if (!Object.keys(result).length) {
    for (const [key, value] of Object.entries(values)) {
      if (SAFE_FIELD.test(key) && value !== undefined && value !== null && value !== '') result[key] = value;
    }
  }
  if (!Object.keys(result).length && order.target && order.target !== 'digital_code') result.Player_ID = order.target;
  return result;
}

function statusValue(value) { return String(value ?? '').trim().toLowerCase(); }
function summary(response, data) {
  const payload = data?.data?.order || data?.data || {};
  return {
    http_status: response?.status ?? null,
    api_error: data?.error === true,
    provider_status: payload?.status ?? null,
    order_number: payload?.order_number ?? null,
    message: typeof data?.message === 'string' ? data.message.slice(0, 300) : null,
  };
}

function classifyHttp(result, action) {
  if (result.networkError) return { outcome: 'ambiguous', error: result.networkError, durationMs: result.durationMs, requestSummary: { endpoint: action, method: 'GET', queryKeys: result.queryKeys } };
  const { response, data } = result;
  const message = typeof data?.message === 'string' ? data.message : `MEGA API HTTP ${response.status}`;
  if (response.status === 429) {
    const retry = Math.max(10, Math.min(3600, Number(data?.retry_after) || 60));
    return { outcome: 'failed', retryable: true, retryDelaySeconds: retry, error: message, httpStatus: 429, durationMs: result.durationMs, requestSummary: { endpoint: action, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(response, data) };
  }
  if ([401, 403, 400, 404, 422].includes(response.status)) {
    return { outcome: 'failed', retryable: false, error: message, httpStatus: response.status, durationMs: result.durationMs, requestSummary: { endpoint: action, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(response, data) };
  }
  if (response.status >= 500 || !response.ok) {
    return { outcome: 'ambiguous', error: message, httpStatus: response.status, durationMs: result.durationMs, requestSummary: { endpoint: action, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(response, data) };
  }
  return null;
}

export async function executeMegaOrder({ provider, order, product, providerProduct, requestUuid }) {
  if (provider.adapter_code !== 'mega_api') throw new Error('Unsupported MEGA adapter');
  const productId = providerProduct?.external_product_id || providerProduct?.external_sku;
  if (!productId || !/^\d+$/.test(String(productId))) throw new Error('MEGA product ID is missing or invalid; sync and map the provider product first');
  if (!requestUuid || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestUuid)) throw new Error('Stable provider UUID is missing or invalid');
  const fields = dynamicQuery(order, product);
  const query = { qty: order.qty, ...fields, uuid: requestUuid };
  const endpoint = `${API_ROOT}/requestorder/${encodeURIComponent(String(productId))}/params`;
  const result = await request(provider, endpoint, query);
  const rejected = classifyHttp(result, endpoint);
  if (rejected) return rejected;
  const data = result.data || {};
  const payload = data?.data?.order || data?.data || {};
  const orderNumber = payload?.order_number;
  const status = statusValue(payload?.status);
  const hasAcceptedOrder = (result.response.status === 200 || result.response.status === 201) && (typeof orderNumber === 'string' || typeof orderNumber === 'number');
  // MEGA may return HTTP 201 + error=true for an already-existing UUID. This is an accepted existing order, not a new failure.
  if (hasAcceptedOrder && (data.error === false || data.error === true || status)) {
    const externalRef = String(orderNumber);
    if (['completed', 'success', 'done'].includes(status)) {
      return { outcome: 'completed', externalRef, durationMs: result.durationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(result.response, data) };
    }
    if (['processing', 'pending', 'awaiting_response'].includes(status)) {
      return { outcome: 'pending', externalRef, pollDelaySeconds: 30, durationMs: result.durationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(result.response, data) };
    }
  }
  if (data.error === true) {
    return { outcome: 'failed', retryable: false, error: String(data.message || 'MEGA rejected the order'), httpStatus: result.response.status, durationMs: result.durationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(result.response, data) };
  }
  return { outcome: 'ambiguous', error: 'MEGA response did not include a recognized order number and status; manual review required', httpStatus: result.response.status, durationMs: result.durationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(result.response, data) };
}

export async function checkMegaOrder({ provider, externalRef, requestUuid }) {
  if (provider.adapter_code !== 'mega_api') throw new Error('Unsupported MEGA adapter');
  const byUuid = !externalRef;
  const endpoint = byUuid ? `${API_ROOT}/checkordersbyuuid` : `${API_ROOT}/checkorders`;
  const query = byUuid ? { uuids: requestUuid } : { order_ids: externalRef };
  const result = await request(provider, endpoint, query);
  const rejected = classifyHttp(result, endpoint);
  if (rejected) {
    if (rejected.httpStatus === 429) return { outcome: 'pending', externalRef: externalRef || null, pollDelaySeconds: rejected.retryDelaySeconds, durationMs: rejected.durationMs, requestSummary: rejected.requestSummary, responseSummary: rejected.responseSummary };
    return rejected;
  }
  const data = result.data || {};
  const orders = readPath(data, 'data.orders');
  let item = Array.isArray(orders) ? orders[0] : null;
  let detailDurationMs = 0;
  let detailSummary = null;
  if (!item && byUuid && Array.isArray(orders)) {
    return { outcome: 'not_found', durationMs: result.durationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(result.response, data) };
  }
  if (!item && externalRef) {
    const detailEndpoint = `${API_ROOT}/order/${encodeURIComponent(String(externalRef))}`;
    const detail = await request(provider, detailEndpoint);
    detailDurationMs = detail.durationMs || 0;
    if (detail.networkError) return { outcome: 'ambiguous', error: detail.networkError, durationMs: result.durationMs + detailDurationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(result.response, data) };
    const detailRejected = classifyHttp(detail, detailEndpoint);
    if (detailRejected) return detailRejected;
    item = readPath(detail.data, 'data.order');
    detailSummary = summary(detail.response, detail.data);
    if (!item) return { outcome: 'ambiguous', error: 'MEGA did not return this order in either status endpoint; manual review required', durationMs: result.durationMs + detailDurationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys }, responseSummary: detailSummary };
  }
  if (!item) return { outcome: 'ambiguous', error: 'MEGA did not return this order in the status lookup; manual review required', durationMs: result.durationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys }, responseSummary: summary(result.response, data) };
  const status = statusValue(item.status);
  const orderNumber = item.order_number || externalRef || null;
  const responseSummary = { ...(detailSummary || summary(result.response, data)), provider_status: item.status ?? null, order_number: orderNumber, codes_count: Array.isArray(item.codes) ? item.codes.length : 0 };
  const requestSummary = { endpoint, method: 'GET', queryKeys: result.queryKeys };
  if (['completed', 'success', 'done'].includes(status)) return { outcome: 'completed', externalRef: orderNumber, durationMs: result.durationMs + detailDurationMs, requestSummary, responseSummary };
  if (['cancelled', 'failed', 'rejected'].includes(status)) return { outcome: 'failed', retryable: false, error: item.noteplus || (Array.isArray(item.notes) ? item.notes.join('; ') : null) || `MEGA order status: ${status}`, durationMs: result.durationMs, requestSummary, responseSummary };
  if (['processing', 'pending', 'awaiting_response'].includes(status)) return { outcome: 'pending', externalRef: orderNumber, pollDelaySeconds: 30, durationMs: result.durationMs, requestSummary, responseSummary };
  return { outcome: 'ambiguous', error: `Unrecognized MEGA order status: ${String(item.status).slice(0, 100)}`, durationMs: result.durationMs, requestSummary, responseSummary };
}
