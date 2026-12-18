import { assertSafeProviderBaseUrl } from './provider-url.mjs';

const API_ROOT = '/client/api';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function resolveToken(provider) {
  const ref = provider?.secret_ref;
  if (typeof ref !== 'string' || !/^[A-Z][A-Z0-9_]{2,100}$/.test(ref)) {
    throw new Error('Alzaeem API token environment variable is not configured');
  }
  const value = process.env[ref];
  if (!value) throw new Error('Missing Alzaeem API token environment variable: ' + ref);
  return value;
}

function apiUrl(provider, path) {
  const base = assertSafeProviderBaseUrl(provider.base_url, { allowHttpLocal: false });
  if (base.hostname.toLowerCase() !== 'api.alzaeemstore.com') {
    throw new Error('Alzaeem API base URL must be https://api.alzaeemstore.com');
  }
  const url = new URL(path, base);
  if (url.origin !== base.origin) throw new Error('Alzaeem endpoint escaped configured base URL');
  return url;
}

export async function requestAlzaeemApi(provider, path, query = {}) {
  const url = apiUrl(provider, path);
  for (const [key, value] of Object.entries(query)) {
    if (typeof key !== 'string' || !key.length || key.length > 120 || /[\\u0000-\\u001F\\u007F]/.test(key)) throw new Error('Invalid Alzaeem query parameter name');
    if (value === undefined || value === null || value === '') continue;
    url.searchParams.set(key, String(value));
  }
  const controller = new AbortController();
  const timeoutMs = Math.max(3000, Math.min(Number(provider.request_config?.timeout_ms) || 20000, 60000));
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json', 'api-token': resolveToken(provider) },
      signal: controller.signal,
      redirect: 'error',
      cache: 'no-store',
    });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : {}; }
    catch { data = { _invalid_json: true, _body_preview: raw.slice(0, 500) }; }
    return { response, data, durationMs: Date.now() - started, queryKeys: [...url.searchParams.keys()] };
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('Alzaeem API request timed out');
    if (error instanceof TypeError) throw new Error('Alzaeem API network request failed');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function statusValue(value) {
  return String(value ?? '').trim().toLowerCase();
}

function responseSummary(response, data) {
  const payload = data?.data && !Array.isArray(data.data) && typeof data.data === 'object' ? data.data : {};
  return {
    http_status: response?.status ?? null,
    api_status: data?.status ?? null,
    api_code: data?.code ?? null,
    provider_status: payload.status ?? null,
    order_id: payload.order_id ?? null,
    response_keys: data && typeof data === 'object' ? Object.keys(data).slice(0, 25) : [],
  };
}

function classifyApiError(response, data, endpoint, queryKeys, durationMs) {
  const code = Number(data?.code);
  const message = typeof data?.msg === 'string' ? data.msg.slice(0, 500)
    : typeof data?.message === 'string' ? data.message.slice(0, 500)
    : 'Alzaeem API rejected the request';
  if (code === 111 || response?.status === 429) {
    return { outcome: 'failed', retryable: true, retryDelaySeconds: 60, error: message,
      httpStatus: response?.status ?? null, durationMs,
      requestSummary: { endpoint, method: 'GET', queryKeys },
      responseSummary: responseSummary(response, data) };
  }
  if (code === 500 || (response && response.status >= 500)) {
    return { outcome: 'ambiguous', error: message, httpStatus: response?.status ?? null, durationMs,
      requestSummary: { endpoint, method: 'GET', queryKeys },
      responseSummary: responseSummary(response, data) };
  }
  if (Number.isFinite(code) && code > 0) {
    return { outcome: 'failed', retryable: false, error: 'Alzaeem API error ' + code + ': ' + message,
      httpStatus: response?.status ?? null, durationMs,
      requestSummary: { endpoint, method: 'GET', queryKeys },
      responseSummary: responseSummary(response, data) };
  }
  if (response && !response.ok) {
    if (response.status >= 400 && response.status < 500) {
      return { outcome: 'failed', retryable: false, error: message, httpStatus: response.status, durationMs,
        requestSummary: { endpoint, method: 'GET', queryKeys },
        responseSummary: responseSummary(response, data) };
    }
    return { outcome: 'ambiguous', error: message, httpStatus: response.status, durationMs,
      requestSummary: { endpoint, method: 'GET', queryKeys },
      responseSummary: responseSummary(response, data) };
  }
  if (data?._invalid_json) {
    return { outcome: 'ambiguous', error: 'Alzaeem returned an invalid JSON response; manual review required',
      httpStatus: response?.status ?? null, durationMs,
      requestSummary: { endpoint, method: 'GET', queryKeys },
      responseSummary: responseSummary(response, data) };
  }
  return null;
}

function readOrderFields(order, product, providerProduct) {
  const recipient = order?.recipient && typeof order.recipient === 'object' ? order.recipient : {};
  const dynamic = order?.dynamic_fields && typeof order.dynamic_fields === 'object' ? order.dynamic_fields : {};
  const values = { ...recipient, ...dynamic };
  const definitions = [
    ...(Array.isArray(product?.required_fields) ? product.required_fields : []),
    ...(Array.isArray(product?.optional_fields) ? product.optional_fields : []),
  ];
  const byKey = new Map(definitions.filter(field => field && typeof field.key === 'string').map(field => [field.key, field]));
  const raw = providerProduct?.raw_catalog && typeof providerProduct.raw_catalog === 'object' ? providerProduct.raw_catalog : {};
  const rawParams = Array.isArray(raw.params) ? raw.params : [];
  const paramNames = rawParams.length && rawParams.every(item => typeof item === 'string')
    ? rawParams
    : definitions.filter(field => field && typeof field.key === 'string').map(field => field.key);
  const fieldMap = product?.provider_field_map && typeof product.provider_field_map === 'object' ? product.provider_field_map : {};
  const query = {};
  for (const externalName of paramNames) {
    if (typeof externalName !== 'string' || !externalName.trim() || externalName.length > 120) {
      throw new Error('Alzaeem product contains an invalid parameter definition');
    }
    const sourceKey = typeof fieldMap[externalName] === 'string' ? fieldMap[externalName] : externalName;
    const definition = byKey.get(sourceKey) || byKey.get(externalName);
    let value = sourceKey === 'target' || externalName === 'target' ? order?.target : values[sourceKey];
    if ((value === undefined || value === null || value === '') && definition?.default_value !== undefined) value = definition.default_value;
    if (value === undefined || value === null || value === '') {
      throw new Error('Missing required Alzaeem product field: ' + externalName);
    }
    if (typeof value === 'object') throw new Error('Alzaeem product field must be a scalar value: ' + externalName);
    query[externalName] = String(value);
  }
  if (!paramNames.length && definitions.length) {
    throw new Error('Alzaeem product parameters are not mapped; review the product required fields before enabling automatic execution');
  }
  return query;
}

function validateQuantity(order, providerProduct) {
  const raw = providerProduct?.raw_catalog && typeof providerProduct.raw_catalog === 'object' ? providerProduct.raw_catalog : {};
  const qtyValues = raw.qty_values;
  if (qtyValues === null || qtyValues === undefined) return 1;
  const qty = Number(order?.qty);
  if (!Number.isSafeInteger(qty) || qty < 1) throw new Error('Invalid order quantity for Alzaeem');
  if (Array.isArray(qtyValues)) {
    const allowed = qtyValues.map(Number);
    if (!allowed.includes(qty)) throw new Error('Alzaeem quantity is not in the provider allowed values list');
    return qty;
  }
  if (typeof qtyValues === 'object') {
    const min = qtyValues.min == null ? null : Number(qtyValues.min);
    const max = qtyValues.max == null ? null : Number(qtyValues.max);
    if ((min !== null && qty < min) || (max !== null && qty > max)) {
      throw new Error('Alzaeem quantity is outside the provider min/max range');
    }
  }
  return qty;
}

function mapOrderStatus(status, externalRef, durationMs, endpoint, queryKeys, response) {
  const normalized = statusValue(status);
  const base = {
    externalRef: externalRef == null ? null : String(externalRef),
    durationMs,
    requestSummary: { endpoint, method: 'GET', queryKeys },
    responseSummary: response,
  };
  if (normalized === 'accept') return { outcome: 'completed', ...base };
  if (normalized === 'wait') return { outcome: 'pending', pollDelaySeconds: 30, ...base };
  if (normalized === 'reject') return { outcome: 'failed', retryable: false, error: 'Alzaeem rejected the order', ...base };
  return { outcome: 'ambiguous', error: 'Alzaeem returned an unrecognized order status; manual review required', ...base };
}

export async function executeAlzaeemOrder({ provider, order, product, providerProduct, requestUuid }) {
  if (provider?.adapter_code !== 'alzaeem_api') throw new Error('Unsupported Alzaeem adapter');
  if (!requestUuid || !UUID_V4.test(String(requestUuid))) throw new Error('Stable Alzaeem order_uuid (UUID v4) is missing or invalid');
  const externalId = providerProduct?.external_product_id;
  if (!externalId || !/^[0-9]+$/.test(String(externalId))) throw new Error('Alzaeem product ID is missing or invalid; sync and map the provider product first');
  const qty = validateQuantity(order, providerProduct);
  const fields = readOrderFields(order, product, providerProduct);
  const endpoint = API_ROOT + '/newOrder/' + encodeURIComponent(String(externalId)) + '/params';
  const query = { qty, ...fields, order_uuid: requestUuid };
  const result = await requestAlzaeemApi(provider, endpoint, query);
  const classified = classifyApiError(result.response, result.data, endpoint, result.queryKeys, result.durationMs);
  if (classified) return classified;
  const payload = result.data?.data && typeof result.data.data === 'object' ? result.data.data : null;
  if (String(result.data?.status || '').toUpperCase() !== 'OK' || !payload || payload.order_id == null) {
    return { outcome: 'ambiguous', error: 'Alzaeem response did not contain a valid order_id; manual review required',
      httpStatus: result.response.status, durationMs: result.durationMs,
      requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys },
      responseSummary: responseSummary(result.response, result.data) };
  }
  return mapOrderStatus(payload.status, payload.order_id, result.durationMs, endpoint, result.queryKeys, responseSummary(result.response, result.data));
}

export async function checkAlzaeemOrder({ provider, externalRef, requestUuid }) {
  if (provider?.adapter_code !== 'alzaeem_api') throw new Error('Unsupported Alzaeem adapter');
  const byUuid = !externalRef;
  if (byUuid && (!requestUuid || !UUID_V4.test(String(requestUuid)))) throw new Error('Stable Alzaeem order UUID is missing or invalid');
  const endpoint = API_ROOT + '/check';
  const lookup = byUuid ? String(requestUuid) : String(externalRef);
  const query = { orders: '[' + lookup + ']', ...(byUuid ? { uuid: 1 } : {}) };
  const result = await requestAlzaeemApi(provider, endpoint, query);
  const classified = classifyApiError(result.response, result.data, endpoint, result.queryKeys, result.durationMs);
  if (classified) {
    if (classified.httpStatus === 429 || classified.retryable) {
      return { outcome: 'pending', externalRef: externalRef || null, pollDelaySeconds: 60, durationMs: result.durationMs,
        requestSummary: classified.requestSummary, responseSummary: classified.responseSummary };
    }
    return classified;
  }
  const rows = Array.isArray(result.data?.data) ? result.data.data : [];
  const item = rows[0];
  if (!item) {
    if (byUuid) return { outcome: 'not_found', durationMs: result.durationMs,
      requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys },
      responseSummary: responseSummary(result.response, result.data) };
    return { outcome: 'ambiguous', error: 'Alzaeem did not return the requested order; manual review required',
      durationMs: result.durationMs, requestSummary: { endpoint, method: 'GET', queryKeys: result.queryKeys },
      responseSummary: responseSummary(result.response, result.data) };
  }
  return mapOrderStatus(item.status, item.order_id || externalRef, result.durationMs, endpoint, result.queryKeys, responseSummary(result.response, result.data));
}
