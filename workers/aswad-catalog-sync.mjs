// Persists a parsed ASWAD catalog in its own namespace:
//   providers            one row, code 'aswad_topup', never active (nothing can be ordered)
//   provider_products    ASWAD products, keyed by (provider_id, external_product_id)
//   settings             'aswad_catalog' holds the ASWAD category tree and sync diagnostics
// It never touches the TAIM `products` / `categories` tables. Admin overrides (TAIM image and
// selling price) live in provider_products.raw_meta, which sync never writes.
import { ASWAD_BASE_URL, ASWAD_TOKEN_ENV } from './aswad-api-adapter.mjs';

export const ASWAD_PROVIDER_CODE = 'aswad_topup';
export const ASWAD_SNAPSHOT_KEY = 'aswad_catalog';
export const SOURCE_KEY = 'storefront_source';

/** Anything other than an explicit 'aswad' is the native TAIM catalog. */
export const resolveSource = (value) => (value === 'aswad' ? 'aswad' : 'taim');

const fail = (step, error) => { throw new Error(`ASWAD ${step} failed: ${error.message}`); };

export async function findAswadProviderId(db) {
  const { data, error } = await db.from('providers').select('id').eq('code', ASWAD_PROVIDER_CODE).maybeSingle();
  if (error) fail('provider lookup', error);
  return data?.id ?? null;
}

export async function ensureAswadProvider(db) {
  const existing = await findAswadProviderId(db);
  if (existing) return existing;
  const { data, error } = await db.from('providers').insert({
    code: ASWAD_PROVIDER_CODE, name: 'ASWAD TOP UP', base_url: ASWAD_BASE_URL, adapter_code: 'aswad_topup',
    auth_type: 'api_key_header', secret_ref: ASWAD_TOKEN_ENV, mode: 'sandbox', active: false,
  }).select('id').single();
  if (error) fail('provider creation', error);
  return data.id;
}

export function toProviderRow(product, providerId, syncedAt, existingMeta = {}) {
  const price = product.cost === null ? null : Math.round(product.cost * 10000) / 10000;
  const id = String(product.externalId);
  const catalogMeta = {
    categoryId: product.categoryId, cost: product.cost, available: product.available, productType: product.productType,
    params: product.params, inputSchema: product.inputSchema, qtyValues: product.qtyValues,
  };
  // The production alias trigger copies raw_meta over raw_catalog. Send the complete
  // catalog payload in BOTH fields so category links survive that trigger, while
  // carrying forward only TAIM-owned overrides from the previous row.
  const rawMeta = {
    ...catalogMeta,
    ...(typeof existingMeta?.taim_image_url === 'string' ? { taim_image_url: existingMeta.taim_image_url } : {}),
    ...(Number.isFinite(Number(existingMeta?.taim_price_usd)) && Number(existingMeta?.taim_price_usd) > 0
      ? { taim_price_usd: Number(existingMeta.taim_price_usd) } : {}),
  };
  return {
    provider_id: providerId, external_product_id: id, external_sku: id, name: product.name, external_name: product.name,
    currency: product.currency ?? 'USD', currency_code: product.currency ?? 'USD',
    provider_price: price, cost_price: price, active: product.visible, synced_at: syncedAt,
    raw_catalog: catalogMeta,
    raw_meta: rawMeta,
  };
}

async function existingRows(db, providerId) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('provider_products').select('id,external_product_id,active,raw_meta')
      .eq('provider_id', providerId).order('id').range(from, from + 999);
    if (error) fail('catalog read', error);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

export async function syncAswadCatalog(db, parsed, { now = () => new Date().toISOString(), batchSize = 100 } = {}) {
  const providerId = await ensureAswadProvider(db);
  const syncedAt = now();
  const previous = await existingRows(db, providerId);
  const previousByExternalId = new Map(previous.map((row) => [row.external_product_id, row.raw_meta ?? {}]));
  const rows = parsed.products.map((product) =>
    toProviderRow(product, providerId, syncedAt, previousByExternalId.get(String(product.externalId)) ?? {}),
  );
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const { error } = await db.from('provider_products')
      .upsert(rows.slice(offset, offset + batchSize), { onConflict: 'provider_id,external_product_id' });
    if (error) fail(`catalog save (batch ${offset / batchSize + 1})`, error);
  }
  // Products the supplier no longer returns are hidden, never deleted.
  const current = new Set(rows.map((row) => row.external_product_id));
  const stale = previous.filter((row) => row.active && !current.has(row.external_product_id)).map((row) => row.id);
  for (let offset = 0; offset < stale.length; offset += batchSize) {
    const { error } = await db.from('provider_products').update({ active: false }).eq('provider_id', providerId).in('id', stale.slice(offset, offset + batchSize));
    if (error) fail('stale product update', error);
  }
  const counts = {
    categories: parsed.categories.length,
    products: rows.length,
    visible: parsed.products.filter((p) => p.visible).length,
    available: parsed.products.filter((p) => p.visible && p.available).length,
    removed: stale.length,
  };
  // Written last: the storefront category tree only changes once every product batch is saved.
  const snapshot = { syncedAt, counts, diagnostics: parsed.diagnostics, categories: parsed.categories };
  const { error } = await db.from('settings')
    .upsert({ key: ASWAD_SNAPSHOT_KEY, value: JSON.stringify(snapshot), is_public: false }, { onConflict: 'key' });
  if (error) fail('category save', error);
  return snapshot;
}

/** Customer-safe view of a stored row: no supplier cost, no supplier media. */
export function toPublicProduct(row) {
  const price = Number(row.raw_meta?.taim_price_usd);
  const catalog = { ...(row.raw_meta ?? {}), ...(row.raw_catalog ?? {}) };
  const inputSchema = Array.isArray(catalog.inputSchema) ? catalog.inputSchema
    .filter((field) => field && typeof field === 'object' && !Array.isArray(field))
    .slice(0, 30)
    .map((field) => ({
      key: typeof field.key === 'string' ? field.key.slice(0, 80) : '',
      label: typeof field.label === 'string' ? field.label.slice(0, 120) : '',
      type: typeof field.type === 'string' ? field.type.slice(0, 40) : 'text',
      required: field.required === true || field.required === 1 || field.required === 'true',
    })) : [];
  const params = Array.isArray(catalog.params)
    ? catalog.params.filter((value) => typeof value === 'string').slice(0, 20) : [];
  const qtyValues = Array.isArray(catalog.qtyValues)
    ? catalog.qtyValues.slice(0, 100)
    : catalog.qtyValues && typeof catalog.qtyValues === 'object'
      ? { min: catalog.qtyValues.min ?? null, max: catalog.qtyValues.max ?? null }
      : null;
  return {
    id: String(row.external_product_id),
    name: row.name,
    categoryId: catalog.categoryId ?? null,
    available: catalog.available === true,
    image: typeof row.raw_meta?.taim_image_url === 'string' ? row.raw_meta.taim_image_url : null,
    price: Number.isFinite(price) && price > 0 ? price : null,
    productType: typeof catalog.productType === 'string' ? catalog.productType : null,
    params, inputSchema, qtyValues,
  };
}
