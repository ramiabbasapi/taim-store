import { assertSafeProviderBaseUrl } from './provider-url.mjs';

const SAFE_HEADER = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

function getPath(source, path) {
  if (typeof path !== 'string' || !/^[a-zA-Z0-9_.-]{1,180}$/.test(path) || /(^|\.)(?:__proto__|constructor|prototype)(\.|$)/.test(path)) return undefined;
  return path.split('.').reduce((value, key) => value == null ? undefined : value[key], source);
}

function resolveSecret(provider) {
  const ref = provider.secret_ref;
  if (!ref) return '';
  if (!/^[A-Z][A-Z0-9_]{2,100}$/.test(ref)) throw new Error('Invalid secret_ref; use an environment variable name');
  const value = process.env[ref];
  if (!value) throw new Error(`Missing provider credential environment variable: ${ref}`);
  return value;
}

function buildAuth(provider, secret) {
  const headers = {};
  if (provider.auth_type === 'bearer') headers.authorization = `Bearer ${secret}`;
  else if (provider.auth_type === 'api_key_header') {
    const headerName = provider.request_config?.api_key_header || 'x-api-key';
    if (!SAFE_HEADER.test(headerName) || /^(authorization|host|content-length|cookie)$/i.test(headerName)) throw new Error('Invalid API key header name');
    headers[headerName] = secret;
  } else if (provider.auth_type === 'basic') {
    headers.authorization = `Basic ${Buffer.from(secret).toString('base64')}`;
  } else if (provider.auth_type !== 'none') {
    throw new Error(`Auth type ${provider.auth_type} is not implemented by generic_http adapter`);
  }
  for (const [name, value] of Object.entries(provider.headers_config || {})) {
    if (!SAFE_HEADER.test(name) || /(?:authorization|host|content-length|cookie|api[-_]?key|token|secret|password)/i.test(name)) continue;
    if (typeof value === 'string' && !value.includes('${')) headers[name] = value;
  }
  return headers;
}

function buildPayload(order, provider, product, providerProduct) {
  const config = provider.request_config || {};
  const recipient = { ...(order.recipient || {}) };
  const fieldDefinitions = [
    ...(product?.required_fields || []).map(field => [field, false]),
    ...(product?.optional_fields || []).map(field => [field, true]),
  ];
  for (const [field, optionalField] of fieldDefinitions) {
    if (!field || typeof field.key !== 'string') continue;
    const key = field.key;
    let value = key === 'target' ? order.target : recipient[key];
    if ((value === undefined || value === null || value === '') && field.default_value !== undefined) {
      value = field.default_value;
      if (key !== 'target') recipient[key] = value;
    }
    if (!optionalField && field.required !== false && (value === undefined || value === null || value === '')) {
      throw new Error(`Missing required product field: ${key}`);
    }
    if (value !== undefined && value !== null) {
      if (field.type === 'number' && !Number.isFinite(Number(value))) throw new Error(`Invalid numeric product field: ${key}`);
      if (field.type === 'integer' && !Number.isInteger(Number(value))) throw new Error(`Invalid integer product field: ${key}`);
      if (field.type === 'boolean' && typeof value !== 'boolean') throw new Error(`Invalid boolean product field: ${key}`);
      if (field.type === 'string' && typeof value !== 'string') throw new Error(`Invalid string product field: ${key}`);
      if (field.pattern && (typeof field.pattern !== 'string' || field.pattern.length > 256 || typeof value !== 'string' || !(new RegExp(field.pattern)).test(value))) throw new Error(`Product field validation failed: ${key}`);
    }
  }
  const source = {
    order: { id: order.id, order_no: order.order_no, idempotency_key: order.idempotency_key, target: order.target, qty: order.qty, recipient },
    product: { id: product?.id, sku: product?.provider_sku, name: product?.name },
    provider_product: { sku: providerProduct?.external_sku, id: providerProduct?.id },
  };
  const payload = structuredClone(config.static_body || {});
  const productMap = product?.provider_field_map || {};
  const map = Object.keys(productMap).length ? productMap : (config.field_map || {});
  for (const [externalName, sourcePath] of Object.entries(map)) {
    if (!SAFE_HEADER.test(externalName) && !/^[a-zA-Z0-9_.-]{1,80}$/.test(externalName)) continue;
    const value = getPath(source, sourcePath);
    if (value !== undefined) payload[externalName] = value;
  }
  if (Object.keys(payload).length === 0) throw new Error('Provider request mapping is empty; configure provider_field_map');
  return payload;
}

export async function executeProviderOrder({ provider, order, product, providerProduct }) {
  if (provider.adapter_code !== 'generic_http') throw new Error('Unsupported provider adapter');
  const config = provider.request_config || {};
  const endpoint = config.order_endpoint;
  if (typeof endpoint !== 'string' || !endpoint.startsWith('/')) throw new Error('request_config.order_endpoint must be a relative path');
  const base = assertSafeProviderBaseUrl(provider.base_url, { allowHttpLocal: process.env.NODE_ENV !== 'production' });
  const url = new URL(endpoint, base);
  if (url.origin !== base.origin) throw new Error('Provider endpoint must remain on configured base_url origin');

  const secret = resolveSecret(provider);
  if (provider.auth_type !== 'none' && !secret) throw new Error('Provider credentials are not configured (secret_ref)');
  const method = String(config.method || 'POST').toUpperCase();
  if (!['GET', 'POST', 'PUT'].includes(method)) throw new Error('Provider method must be GET, POST, or PUT');
  const headers = { accept: 'application/json', ...buildAuth(provider, secret) };
  const idempotencyHeader = config.idempotency_header;
  if (provider.supports_idempotency && typeof idempotencyHeader === 'string' && SAFE_HEADER.test(idempotencyHeader)) {
    headers[idempotencyHeader] = `taim-order-${order.id}`;
  }
  const body = buildPayload(order, provider, product, providerProduct);
  let requestUrl = url;
  let requestBody;
  if (method === 'GET') {
    for (const [key, value] of Object.entries(body)) {
      if (!/^[a-zA-Z0-9_.-]{1,80}$/.test(key)) throw new Error('Invalid provider query parameter name');
      requestUrl.searchParams.set(key, typeof value === 'string' ? value : JSON.stringify(value));
    }
  } else {
    headers['content-type'] = 'application/json';
    requestBody = JSON.stringify(body);
  }
  const timeoutMs = Math.max(3000, Math.min(Number(config.timeout_ms) || 20000, 60000));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  let response;
  try {
    response = await fetch(requestUrl, { method, headers, ...(requestBody === undefined ? {} : { body: requestBody }), signal: controller.signal, redirect: 'error' });
  } catch (error) {
    const timeoutOrNetwork = error?.name === 'AbortError' || error instanceof TypeError;
    return { outcome: 'ambiguous', error: timeoutOrNetwork ? 'Network/timeout: provider outcome unknown' : 'Provider request failed', durationMs: Date.now() - started, requestSummary: { endpoint, method, payloadKeys: Object.keys(body) } };
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw_response: text.slice(0, 1000) }; }
  // Response mapping belongs to providers.response_config (the separate admin form), not request_config.
  const responseConfig = provider.response_config || {};
  const statusPath = responseConfig.status_path || config.response_status_path || 'status';
  const successValues = responseConfig.success_values || config.success_values || ['success', 'completed', 'ok', 'done'];
  const providerStatus = getPath(data, statusPath);
  const requireSuccessStatus = responseConfig.require_success_status ?? config.require_success_status;
  const success = response.ok && (requireSuccessStatus === false || successValues.map(value => String(value).toLowerCase()).includes(String(providerStatus).toLowerCase()));
  const externalId = getPath(data, responseConfig.external_id_path || config.response_external_id_path || 'id');
  const safeSummary = { status: response.status, provider_status: providerStatus ?? null, response_keys: data && typeof data === 'object' ? Object.keys(data).slice(0, 30) : [] };
  const externalRef = externalId == null ? null : String(externalId).slice(0, 200);
  const pendingValues = responseConfig.pending_values || config.pending_values || ['processing', 'pending', 'awaiting_response'];
  if (response.ok && pendingValues.map(value => String(value).toLowerCase()).includes(String(providerStatus).toLowerCase()) && typeof config.poll_endpoint === 'string' && config.poll_endpoint.startsWith('/')) {
    if (!externalRef) return { outcome: 'ambiguous', error: 'Provider accepted the order but returned no external reference for status polling', durationMs: Date.now() - started, requestSummary: { endpoint, method, payloadKeys: Object.keys(body) }, responseSummary: safeSummary };
    return { outcome: 'pending', externalRef, pollDelaySeconds: Number(config.poll_delay_seconds) || 30, durationMs: Date.now() - started, requestSummary: { endpoint, method, payloadKeys: Object.keys(body) }, responseSummary: safeSummary };
  }
  if (success) return { outcome: 'completed', externalRef, durationMs: Date.now() - started, requestSummary: { endpoint, method, payloadKeys: Object.keys(body) }, responseSummary: safeSummary };

  // Explicit 4xx responses are treated as definitive rejection. 5xx/202/other uncertain states require review.
  if (response.status >= 400 && response.status < 500) {
    return { outcome: 'failed', error: `Provider rejected request (HTTP ${response.status})`, durationMs: Date.now() - started, httpStatus: response.status, requestSummary: { endpoint, method, payloadKeys: Object.keys(body) }, responseSummary: safeSummary };
  }
  return { outcome: 'ambiguous', error: `Provider response does not confirm completion (HTTP ${response.status})`, durationMs: Date.now() - started, httpStatus: response.status, requestSummary: { endpoint, method, payloadKeys: Object.keys(body) }, responseSummary: safeSummary };
}


/** Poll a previously accepted provider order. The configured endpoint and mappings are data, not executable code. */
export async function checkProviderOrder({ provider, order, providerProduct, externalRef }) {
  if (provider.adapter_code !== 'generic_http') throw new Error('Unsupported provider adapter');
  const config = provider.request_config || {};
  const endpoint = config.poll_endpoint;
  if (typeof endpoint !== 'string' || !endpoint.startsWith('/') || endpoint.startsWith('//')) throw new Error('request_config.poll_endpoint must be a relative path');
  const base = assertSafeProviderBaseUrl(provider.base_url, { allowHttpLocal: process.env.NODE_ENV !== 'production' });
  const url = new URL(endpoint, base);
  if (url.origin !== base.origin) throw new Error('Provider polling endpoint must remain on configured base_url origin');
  const secret = resolveSecret(provider);
  if (provider.auth_type !== 'none' && !secret) throw new Error('Provider credentials are not configured (secret_ref)');
  const headers = { accept: 'application/json', ...buildAuth(provider, secret) };
  const source = {
    order: { id: order.id, order_no: order.order_no, idempotency_key: order.idempotency_key, target: order.target, qty: order.qty, recipient: order.recipient || {} },
    provider_order: { external_ref: externalRef },
    provider_product: { sku: providerProduct?.external_sku, id: providerProduct?.id },
  };
  const map = config.poll_field_map || { external_ref: 'provider_order.external_ref' };
  for (const [key, sourcePath] of Object.entries(map)) {
    if (!/^[a-zA-Z0-9_.-]{1,80}$/.test(key)) throw new Error('Invalid provider polling query parameter name');
    const value = getPath(source, sourcePath);
    if (value !== undefined) url.searchParams.set(key, typeof value === 'string' ? value : JSON.stringify(value));
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.max(3000, Math.min(Number(config.timeout_ms) || 20000, 60000)));
  const started = Date.now();
  let response;
  try {
    response = await fetch(url, { method: 'GET', headers, signal: controller.signal, redirect: 'error' });
  } catch (error) {
    return { outcome: 'ambiguous', error: error?.name === 'AbortError' ? 'Provider status polling timed out' : 'Provider status polling failed', durationMs: Date.now() - started, requestSummary: { endpoint, method: 'GET', queryKeys: [...url.searchParams.keys()] } };
  } finally { clearTimeout(timeout); }
  const raw = await response.text();
  let data;
  try { data = raw ? JSON.parse(raw) : {}; } catch { return { outcome: 'ambiguous', error: 'Provider status response is not valid JSON', durationMs: Date.now() - started, httpStatus: response.status, requestSummary: { endpoint, method: 'GET', queryKeys: [...url.searchParams.keys()] } }; }
  const responseConfig = provider.response_config || {};
  const statusPath = config.poll_status_path || responseConfig.poll_status_path || responseConfig.status_path || 'status';
  const status = getPath(data, statusPath);
  const value = String(status ?? '').toLowerCase();
  const successValues = (config.poll_success_values || responseConfig.poll_success_values || ['completed', 'success', 'done']).map(x => String(x).toLowerCase());
  const failureValues = (config.poll_failure_values || responseConfig.poll_failure_values || ['failed', 'cancelled', 'rejected']).map(x => String(x).toLowerCase());
  const pendingValues = (config.poll_pending_values || responseConfig.poll_pending_values || ['processing', 'pending', 'awaiting_response']).map(x => String(x).toLowerCase());
  const summary = { status: response.status, provider_status: status ?? null, response_keys: data && typeof data === 'object' ? Object.keys(data).slice(0, 30) : [] };
  const requestSummary = { endpoint, method: 'GET', queryKeys: [...url.searchParams.keys()] };
  if (!response.ok) return response.status >= 400 && response.status < 500
    ? { outcome: 'failed', error: `Provider status check rejected (HTTP ${response.status})`, durationMs: Date.now() - started, httpStatus: response.status, requestSummary, responseSummary: summary }
    : { outcome: 'ambiguous', error: `Provider status check uncertain (HTTP ${response.status})`, durationMs: Date.now() - started, httpStatus: response.status, requestSummary, responseSummary: summary };
  if (successValues.includes(value)) return { outcome: 'completed', externalRef, durationMs: Date.now() - started, requestSummary, responseSummary: summary };
  if (failureValues.includes(value)) return { outcome: 'failed', error: `Provider reports final failure: ${String(status).slice(0,100)}`, durationMs: Date.now() - started, requestSummary, responseSummary: summary };
  if (pendingValues.includes(value)) return { outcome: 'pending', externalRef, pollDelaySeconds: Number(config.poll_delay_seconds) || 30, durationMs: Date.now() - started, requestSummary, responseSummary: summary };
  return { outcome: 'ambiguous', error: 'Provider status value is not recognized; manual review required', durationMs: Date.now() - started, requestSummary, responseSummary: summary };
}
