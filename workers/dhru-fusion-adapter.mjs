import { assertSafeProviderBaseUrl } from './provider-url.mjs';

const SAFE_KEY = /^[A-Za-z0-9_.-]{1,100}$/;
const DEFAULT_ENDPOINT = '/api/index.php';

function configOf(provider) { return provider.request_config || {}; }
function endpointOf(provider) {
  const config = configOf(provider);
  const endpoint = config.api_endpoint || DEFAULT_ENDPOINT;
  if (typeof endpoint !== 'string' || !endpoint.startsWith('/') || endpoint.startsWith('//')) throw new Error('Dhru API endpoint must be a relative path');
  const base = assertSafeProviderBaseUrl(provider.base_url);
  const url = new URL(endpoint, base);
  if (url.origin !== base.origin) throw new Error('Dhru API endpoint escaped configured base URL');
  return url;
}
function credentials(provider) {
  const config = configOf(provider);
  const username = config.username;
  const ref = provider.secret_ref;
  if (typeof username !== 'string' || !username.trim()) throw new Error('Dhru username is not configured in request_config.username');
  if (typeof ref !== 'string' || !/^[A-Z][A-Z0-9_]{2,100}$/.test(ref)) throw new Error('Dhru API key environment reference is not configured');
  const apiKey = process.env[ref];
  if (!apiKey) throw new Error(`Missing provider credential environment variable: ${ref}`);
  return { username: username.trim(), apiKey };
}
function decodeResponse(raw) {
  try { return raw ? JSON.parse(raw) : {}; } catch { throw new Error('Dhru API returned invalid JSON'); }
}
function apiError(data) {
  if (data?.ERROR || data?.error === true || data?.success === false) {
    const value = data.ERROR || data.message || data.error || 'Dhru API rejected the request';
    return String(typeof value === 'object' ? value.MESSAGE || value.message || JSON.stringify(value) : value).slice(0, 400);
  }
  return null;
}
export async function dhruRequest(provider, action, parameters = {}) {
  if (!['accountinfo','imeiservicelist','placeimeiorder','getimeiorder','placeimeiorderbulk','getimeiorderbulk'].includes(action)) throw new Error('Unsupported Dhru Fusion action');
  const { username, apiKey } = credentials(provider);
  const url = endpointOf(provider);
  const form = new URLSearchParams({
    username,
    apiaccesskey: apiKey,
    action,
    parameters: Buffer.from(JSON.stringify(parameters), 'utf8').toString('base64'),
  });
  const timeoutMs = Math.max(3000, Math.min(Number(configOf(provider).timeout_ms) || 25000, 60000));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
      redirect: 'error',
    });
    const data = decodeResponse(await response.text());
    const error = apiError(data);
    return { ok: response.ok && !error, status: response.status, data, error: error || (!response.ok ? `Dhru API HTTP ${response.status}` : null), durationMs: Date.now() - started };
  } catch (error) {
    return { ok: false, status: null, data: null, error: error?.name === 'AbortError' ? 'Dhru API request timed out' : 'Dhru API network request failed', durationMs: Date.now() - started };
  } finally { clearTimeout(timer); }
}
function firstObject(value) {
  if (Array.isArray(value)) return value.find(item => item && typeof item === 'object') || null;
  return value && typeof value === 'object' ? value : null;
}
export function normalizeDhruServices(data) {
  const root = data?.SUCCESS || data?.success || data?.services || data?.SERVICES || data?.data || data;
  const result = [];
  const seen = new Set();
  const visit = (node, group = '') => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const child of node) visit(child, group); return; }
    const id = node.SERVICEID ?? node.serviceid ?? node.service_id ?? node.ID ?? node.id;
    const name = node.SERVICENAME ?? node.servicename ?? node.service_name ?? node.NAME ?? node.name;
    const price = node.CREDIT ?? node.credit ?? node.PRICE ?? node.price;
    if (id !== undefined && name !== undefined && price !== undefined) {
      const key = String(id);
      if (!seen.has(key)) { seen.add(key); result.push({ ...node, SERVICEID: id, SERVICENAME: String(name), CREDIT: price, _group: group }); }
      return;
    }
    for (const [key, value] of Object.entries(node)) visit(value, group || key);
  };
  visit(root);
  return result;
}
function fieldsForOrder(order, product) {
  const fields = { ...(order.dynamic_fields || {}), ...(order.recipient || {}) };
  if (order.target && order.target !== 'digital_code') fields.IMEI = order.target;
  const definitions = [...(product?.required_fields || []), ...(product?.optional_fields || [])];
  for (const field of definitions) {
    if (!field || typeof field.key !== 'string' || !SAFE_KEY.test(field.key)) continue;
    const value = field.key === 'target' ? order.target : fields[field.key];
    if (field.required !== false && !field.optional && (value === undefined || value === null || value === '')) throw new Error(`Missing required product field: ${field.key}`);
  }
  return Object.fromEntries(Object.entries(fields).filter(([key, value]) => SAFE_KEY.test(key) && value !== undefined && value !== null && value !== ''));
}
function customFieldPayload(fields) {
  const entries = Object.entries(fields);
  if (!entries.length) return {};
  return { customfield: Buffer.from(JSON.stringify(fields), 'utf8').toString('base64') };
}
function statusResult(data, externalRef, durationMs, endpoint) {
  const row = firstObject(data?.SUCCESS || data?.success || data?.data || data);
  const rawStatus = row?.STATUS ?? row?.status ?? row?.STATUSID ?? row?.status_id;
  const status = String(rawStatus ?? '').toLowerCase();
  const summary = { http_status: 200, provider_status: rawStatus ?? null, reference_id: externalRef || row?.REFERENCEID || row?.referenceid || null };
  if (['4','available','success','completed','complete','done'].includes(status)) return { outcome: 'completed', externalRef: String(externalRef || row?.REFERENCEID || row?.referenceid || ''), durationMs, requestSummary: { endpoint, method: 'POST', action: 'getimeiorder' }, responseSummary: summary };
  if (['3','reject','rejected','failed','error'].includes(status)) return { outcome: 'failed', retryable: false, error: String(row?.CODE || row?.MESSAGE || 'Dhru order rejected').slice(0, 400), durationMs, requestSummary: { endpoint, method: 'POST', action: 'getimeiorder' }, responseSummary: summary };
  if (['0','1','new','inprocess','in process','pending','processing'].includes(status)) return { outcome: 'pending', externalRef: String(externalRef || row?.REFERENCEID || row?.referenceid || ''), pollDelaySeconds: 30, durationMs, requestSummary: { endpoint, method: 'POST', action: 'getimeiorder' }, responseSummary: summary };
  return { outcome: 'ambiguous', error: 'Dhru order status was not recognized; manual review required', durationMs, requestSummary: { endpoint, method: 'POST', action: 'getimeiorder' }, responseSummary: summary };
}
export async function executeDhruOrder({ provider, order, product, providerProduct }) {
  const serviceId = providerProduct?.external_product_id || providerProduct?.external_sku;
  if (!serviceId) throw new Error('Dhru SERVICEID is missing; sync and map the provider service first');
  const fields = fieldsForOrder(order, product);
  const customFields = { ...fields };
  delete customFields.IMEI;
  const custom = customFieldPayload(customFields);
  const parameters = { ID: String(serviceId), ...(fields.IMEI ? { IMEI: fields.IMEI } : {}), ...custom };
  const result = await dhruRequest(provider, 'placeimeiorder', parameters);
  const endpoint = configOf(provider).api_endpoint || DEFAULT_ENDPOINT;
  if (!result.ok) {
    if (result.status === null || result.status >= 500) return { outcome: 'ambiguous', error: result.error, durationMs: result.durationMs, requestSummary: { endpoint, method: 'POST', action: 'placeimeiorder', parameter_keys: Object.keys(parameters) } };
    return { outcome: 'failed', retryable: false, error: result.error, httpStatus: result.status, durationMs: result.durationMs, requestSummary: { endpoint, method: 'POST', action: 'placeimeiorder', parameter_keys: Object.keys(parameters) } };
  }
  const row = firstObject(result.data?.SUCCESS || result.data?.success || result.data?.data || result.data);
  const reference = row?.REFERENCEID ?? row?.referenceid ?? row?.ID ?? row?.id;
  if (reference === undefined || reference === null || reference === '') return { outcome: 'ambiguous', error: 'Dhru accepted response without REFERENCEID; manual review required', durationMs: result.durationMs, requestSummary: { endpoint, method: 'POST', action: 'placeimeiorder', parameter_keys: Object.keys(parameters) } };
  const status = row?.STATUS ?? row?.status;
  if (['4','available','success','completed','done'].includes(String(status ?? '').toLowerCase())) return { outcome: 'completed', externalRef: String(reference), durationMs: result.durationMs, requestSummary: { endpoint, method: 'POST', action: 'placeimeiorder', parameter_keys: Object.keys(parameters) } };
  return { outcome: 'pending', externalRef: String(reference), pollDelaySeconds: 30, durationMs: result.durationMs, requestSummary: { endpoint, method: 'POST', action: 'placeimeiorder', parameter_keys: Object.keys(parameters) }, responseSummary: { reference_id: String(reference), provider_status: status ?? null } };
}
export async function checkDhruOrder({ provider, externalRef }) {
  if (!externalRef) return { outcome: 'ambiguous', error: 'Dhru REFERENCEID is missing; manual review required' };
  const result = await dhruRequest(provider, 'getimeiorder', { ID: String(externalRef) });
  const endpoint = configOf(provider).api_endpoint || DEFAULT_ENDPOINT;
  if (!result.ok) return { outcome: result.status === null || result.status >= 500 ? 'ambiguous' : 'failed', retryable: false, error: result.error, durationMs: result.durationMs, requestSummary: { endpoint, method: 'POST', action: 'getimeiorder' } };
  return statusResult(result.data, String(externalRef), result.durationMs, endpoint);
}
