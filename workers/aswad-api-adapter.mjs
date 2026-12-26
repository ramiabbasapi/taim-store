// ASWAD TOP UP native adapter (server-side only). Docs: https://aswadtopup.com/api-docs/
// Catalog access is read-only. Order submission is deliberately NOT implemented: the order and
// status response formats are undocumented, so buildAswadOrderPath only builds the request path.
import { randomUUID } from 'node:crypto';

export const ASWAD_BASE_URL = 'https://aswadtopup.com';
export const ASWAD_TOKEN_ENV = 'ASWADTOPUP_API_TOKEN';

const MAX_BODY_CHARS = 20_000_000;
const MAX_ITEMS = 20_000;
const MAX_DEPTH = 12;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const API_ERRORS = {
  109: 'Category or product not found',
  120: 'API token is missing',
  121: 'API token is invalid',
  122: 'API access is not allowed for this account',
  123: 'This server IP address is not allowed (check Allowed IPs in the ASWAD account)',
  130: 'ASWAD API is in maintenance',
};

export class AswadError extends Error {
  constructor(message, { status = null, code = null, retryable = false, retryAfterMs = null } = {}) {
    super(message);
    this.name = 'AswadError';
    Object.assign(this, { status, code, retryable, retryAfterMs });
  }
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

async function getOnce(path, { token, fetchImpl, timeoutMs }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  let text;
  try {
    response = await fetchImpl(new URL(path, ASWAD_BASE_URL), {
      method: 'GET',
      headers: { accept: 'application/json', ...(token ? { 'api-token': token } : {}) },
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
    });
    text = await response.text();
  } catch (error) {
    // Never forward the underlying error: it may echo request details.
    throw new AswadError(error?.name === 'AbortError' ? `ASWAD request timed out (GET ${path})` : `Could not connect to ASWAD (GET ${path})`, { retryable: true });
  } finally {
    clearTimeout(timer);
  }
  if (text.length > MAX_BODY_CHARS) throw new AswadError('ASWAD response exceeds the size limit', { status: response.status });
  let data = null;
  try { data = JSON.parse(text); } catch { /* handled below */ }
  const code = isObject(data) && Number.isInteger(Number(data.error_code)) ? Number(data.error_code) : null;
  if (!response.ok || data === null || code !== null || (isObject(data) && data.status === 'ERROR')) {
    const retryAfter = Number(response.headers?.get?.('retry-after'));
    throw new AswadError(
      API_ERRORS[code] || (data === null ? `ASWAD returned a non-JSON response (HTTP ${response.status})` : `ASWAD request failed (HTTP ${response.status}${code ? `, code ${code}` : ''})`),
      {
        status: response.status,
        code,
        retryable: response.status === 429 || response.status >= 500,
        retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : null,
      },
    );
  }
  return data;
}

/** Read-only GET with bounded retry. Non-GET operations are not supported on purpose. */
export async function aswadGet(path, {
  token = process.env[ASWAD_TOKEN_ENV], fetchImpl = fetch, timeoutMs = 30_000, attempts = 3, allowAnonymous = false,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  if (!/^\/client\/api\/(ping|profile|catalog|tree|categories\/all|products|products-wrapped)$/.test(path)) throw new AswadError('ASWAD path is not an allowed read-only route');
  if (!token && !(path === '/client/api/ping' && allowAnonymous)) throw new AswadError(`${ASWAD_TOKEN_ENV} is not configured on this server`);
  if (allowAnonymous && path !== '/client/api/ping') throw new AswadError('Anonymous access is only allowed for the ASWAD ping route');
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await getOnce(path, { token, fetchImpl, timeoutMs });
    } catch (error) {
      if (!error.retryable || attempt >= attempts) throw error;
      // A long Retry-After is reported to the admin rather than holding the request open.
      if (error.retryAfterMs > 30_000) throw error;
      await sleep(error.retryAfterMs ?? 1000 * 2 ** (attempt - 1));
    }
  }
}

function flattenTree(nodes, parentId = null, out = { categories: [], products: [] }, depth = 0) {
  if (depth > MAX_DEPTH) throw new AswadError('ASWAD category tree is nested too deeply');
  for (const node of Array.isArray(nodes) ? nodes : []) {
    if (!isObject(node)) continue;
    // Nested tree structure is authoritative when flat parent_id values are stale.
    const nestedParent = parentId ?? toId(node.parent_id);
    out.categories.push({ ...node, parent_id: nestedParent });
    for (const product of Array.isArray(node.products) ? node.products : []) {
      if (isObject(product)) out.products.push({ ...product, category_id: product.category_id ?? node.id });
    }
    flattenTree(node.categories, toId(node.id), out, depth + 1);
  }
  return out;
}

/** Use ASWAD's documented one-request full-catalog endpoint to avoid separate slow calls. */
export async function fetchAswadCatalog(options = {}) {
  const payload = await aswadGet('/client/api/catalog', options);
  if (!isObject(payload) || payload.status !== 'OK') {
    throw new AswadError('ASWAD full catalog returned an unexpected response');
  }
  return payload;
}

const toId = (value) => (/^[1-9][0-9]{0,14}$/.test(String(value ?? '')) ? Number(value) : null);
const cleanName = (value) => String(value ?? '')
  .replace(/aswad(\s*top\s*-?\s*up)?/gi, ' ')
  .replace(/[اأ]سود\s*توب\s*[اأآ]ب/g, ' ')
  .replace(/\s+/g, ' ').trim().slice(0, 200);
const isAvailable = (value) => value === true || value === 1 || value === '1' || value === 'true';
const stringList = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === 'string' && /^[\p{L}\p{N}_.\- ]{1,64}$/u.test(v)).slice(0, 20) : []);
const ASWAD_IMAGE_HOST = new URL(ASWAD_BASE_URL).hostname.toLowerCase();
function safeAswadImage(value) {
  if (typeof value !== 'string' || value.length > 2000) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== ASWAD_IMAGE_HOST ||
        url.username || url.password || url.port || !url.pathname.startsWith('/')) return null;
    return url.toString();
  } catch { return null; }
}

function safeJson(value) {
  if (value === null || value === undefined) return null;
  const text = JSON.stringify(value, (key, child) => (/img|image|icon|logo|photo|url/i.test(key) ? undefined : child));
  return text && text.length <= 4000 && !/https?:/i.test(text) ? JSON.parse(text) : null;
}

/**
 * Validate and normalize a catalog payload. Output is built from an allow-list, so supplier
 * image fields are retained only when they point to the official HTTPS supplier host.
 */
export function parseAswadCatalog(payload) {
  if (!isObject(payload) || payload.status !== 'OK') throw new AswadError('ASWAD catalog response has an unexpected shape (status is not OK)');
  const tree = flattenTree(payload.categories);
  const flatCategories = Array.isArray(payload.flat_categories) ? payload.flat_categories : [];
  const rawCategories = flatCategories.length ? flatCategories : tree.categories;
  const rawProducts = Array.isArray(payload.products) ? payload.products : tree.products;
  if (!rawCategories.length || !rawProducts.length) throw new AswadError('ASWAD catalog is empty; nothing was changed');
  if (rawCategories.length > MAX_ITEMS || rawProducts.length > MAX_ITEMS) throw new AswadError('ASWAD catalog exceeds the item limit');
  for (const [field, list] of [['categories_count', rawCategories], ['products_count', rawProducts]]) {
    if (payload[field] !== undefined && Number(payload[field]) !== list.length) {
      throw new AswadError(`ASWAD catalog is incomplete: ${field}=${Number(payload[field])} but ${list.length} items were returned`);
    }
  }

  const diagnostics = { sourceCategories: rawCategories.length, treeCategories: tree.categories.length, treeProducts: tree.products.length, sourceProducts: rawProducts.length, invalidCategories: 0, orphanCategories: 0, invalidProducts: 0, unclassified: 0, autoSubcategories: 0, groupedDirectProducts: 0, reusedExistingCategories: 0, ambiguousExistingCategories: 0, badPrice: 0, badCurrency: 0, orphanSamples: [], samples: [] };
  const byId = new Map();
  for (const raw of rawCategories) {
    const id = toId(raw?.id);
    const name = cleanName(raw?.name);
    if (!id || !name) { diagnostics.invalidCategories += 1; continue; }
    if (byId.has(id)) throw new AswadError(`ASWAD catalog repeats category ${id}`);
    byId.set(id, { id, parentId: toId(raw.parent_id), name, image: safeAswadImage(raw.category_img) });
  }

  // Merge hierarchy from the nested tree over the flat list. The flat list provides
  // completeness, while nested parent-child links are the reliable hierarchy.
  for (const raw of tree.categories) {
    const id = toId(raw?.id);
    const name = cleanName(raw?.name);
    if (!id || !name) continue;
    const previous = byId.get(id);
    byId.set(id, { id, name, parentId: toId(raw.parent_id), image: safeAswadImage(raw.category_img) ?? previous?.image ?? null });
  }

  const reachesRoot = (category) => {
    const seen = new Set();
    for (let node = category; node; node = node.parentId === null ? null : byId.get(node.parentId)) {
      if (node.parentId === null) return true;
      if (seen.has(node.id)) return false;
      seen.add(node.id);
    }
    return false;
  };
  const allCategories = [...byId.values()];
  const orphaned = allCategories.filter((category) => !reachesRoot(category));
  diagnostics.orphanCategories = orphaned.length;
  diagnostics.orphanSamples = orphaned.slice(0, 20).map(({ id, parentId, name }) => ({ id, parentId, name, parentExists: byId.has(parentId) }));

  // Keep every valid supplier category. If the supplier omits a parent, promote the
  // affected node to a root instead of dropping it and hiding all products assigned to it.
  const repairedRoots = new Set(orphaned
    .filter((category) => category.parentId !== null && !byId.has(category.parentId))
    .map((category) => category.id));
  // Break parent cycles deterministically at the lowest ID in each cycle.
  for (const category of allCategories) {
    const path = [];
    const positions = new Map();
    let node = category;
    while (node && node.parentId !== null && byId.has(node.parentId)) {
      if (positions.has(node.id)) {
        const cycle = path.slice(positions.get(node.id));
        repairedRoots.add(Math.min(...cycle));
        break;
      }
      positions.set(node.id, path.length);
      path.push(node.id);
      node = byId.get(node.parentId);
    }
  }
  const categoryImageById = new Map();
  for (const raw of rawProducts) {
    const categoryId = toId(raw?.category_id);
    const image = safeAswadImage(raw?.category_img);
    if (categoryId && image && !categoryImageById.has(categoryId)) categoryImageById.set(categoryId, image);
  }
  diagnostics.promotedOrphans = repairedRoots.size;
  const categories = allCategories.map((category) => ({
    id: category.id,
    parentId: repairedRoots.has(category.id) ? null : category.parentId,
    name: category.name,
    image: category.image ?? categoryImageById.get(category.id) ?? null,
  }));
  const categoryIds = new Set(categories.map((c) => c.id));

  // If a product ID is stale/missing, use category_name only when it maps uniquely.
  const nameToIds = new Map();
  for (const category of categories) {
    const key = cleanName(category.name).toLocaleLowerCase();
    const ids = nameToIds.get(key) ?? [];
    ids.push(category.id);
    nameToIds.set(key, ids);
  }
  const uniqueNameId = (name) => {
    const ids = nameToIds.get(cleanName(name).toLocaleLowerCase()) ?? [];
    return ids.length === 1 ? ids[0] : null;
  };

  // Products embedded in the nested tree inherit their exact leaf-category ID. Prefer
  // that relationship whenever the flat product row omits or carries a stale category ID.
  const treeProductCategory = new Map();
  for (const product of tree.products) {
    const id = toId(product?.id);
    const categoryId = toId(product?.category_id);
    if (id && categoryId) treeProductCategory.set(id, categoryId);
  }

  const products = [];
  const seenProducts = new Set();
  const note = (externalId, reason, details = {}) => {
    if (diagnostics.samples.length < 20) diagnostics.samples.push({ id: externalId, reason, ...details });
  };
  for (const raw of rawProducts) {
    const externalId = toId(raw?.id);
    const name = cleanName(raw?.name);
    if (!externalId || !name) { diagnostics.invalidProducts += 1; continue; }
    if (seenProducts.has(externalId)) throw new AswadError(`ASWAD catalog repeats product ${externalId}`);
    seenProducts.add(externalId);
    // parent_id is the supplier's parent category, not a safe substitute for the
    // product's leaf category_id. Falling back to it can put products in the wrong section.
    const suppliedCategoryId = toId(raw.category_id);
    const nestedCategoryId = treeProductCategory.get(externalId) ?? null;
    const categoryId = suppliedCategoryId && categoryIds.has(suppliedCategoryId)
      ? suppliedCategoryId
      : nestedCategoryId && categoryIds.has(nestedCategoryId)
        ? nestedCategoryId
        : uniqueNameId(raw.category_name);
    const classified = categoryId !== null;
    const cost = typeof raw.price === 'number' || (typeof raw.price === 'string' && raw.price.trim()) ? Number(raw.price) : NaN;
    const goodPrice = Number.isFinite(cost) && cost >= 0 && cost < 1e12;
    const currency = String(raw.currency ?? '').toUpperCase();
    if (!classified) {
      diagnostics.unclassified += 1;
      note(externalId, 'unclassified', { categoryId: suppliedCategoryId, categoryName: cleanName(raw.category_name) });
    }
    if (!goodPrice) { diagnostics.badPrice += 1; note(externalId, 'invalid price'); }
    if (currency !== 'USD') { diagnostics.badCurrency += 1; note(externalId, 'unsupported currency'); }
    products.push({
      externalId, name, categoryId: classified ? categoryId : null,
      cost: goodPrice ? cost : null, currency: currency === 'USD' ? 'USD' : null,
      available: isAvailable(raw.available), visible: classified && goodPrice && currency === 'USD',
      productType: typeof raw.product_type === 'string' ? raw.product_type.slice(0, 40) : null,
      params: stringList(raw.params), inputSchema: safeJson(raw.input_schema), qtyValues: safeJson(raw.qty_values),
      image: safeAswadImage(raw.image),
    });
  }
  // Every supplier product gets a product-named child category unless ASWAD already
  // provides an exact matching category (the source category itself or one of its children).
  // Products with the same name under the same supplier category share one child category.
  const normalizeCategoryName = (value) => cleanName(value).normalize('NFKC').replace(/\\s+/g, ' ').toLocaleLowerCase();
  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const childrenByParentAndName = new Map();
  for (const category of categories) {
    if (category.parentId === null) continue;
    const key = `${category.parentId}: ${normalizeCategoryName(category.name)}`;
    const matches = childrenByParentAndName.get(key) ?? [];
    matches.push(category.id);
    childrenByParentAndName.set(key, matches);
  }
  const groups = new Map();
  for (const product of products) {
    const sourceCategoryId = product.categoryId;
    if (sourceCategoryId === null) continue;
    const sourceCategory = categoryById.get(sourceCategoryId);
    if (!sourceCategory) continue;
    product.sourceCategoryId = sourceCategoryId;
    const productNameKey = normalizeCategoryName(product.name);
    if (normalizeCategoryName(sourceCategory.name) === productNameKey) {
      product.categoryId = sourceCategoryId;
      diagnostics.reusedExistingCategories += 1;
      continue;
    }
    const childKey = `${sourceCategoryId}: ${productNameKey}`;
    const existingChildren = childrenByParentAndName.get(childKey) ?? [];
    if (existingChildren.length) {
      product.categoryId = Math.min(...existingChildren);
      diagnostics.reusedExistingCategories += 1;
      if (existingChildren.length > 1) diagnostics.ambiguousExistingCategories += 1;
      continue;
    }
    const group = groups.get(childKey) ?? { sourceCategoryId, name: product.name, products: [] };
    group.products.push(product);
    groups.set(childKey, group);
  }
  const generatedCategories = [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(([key, group]) => {
      // ASWAD product IDs are unique and numeric. Using the smallest ID in a same-name
      // group keeps category IDs stable across repeated catalog imports.
      const generatedId = -(1_000_000 + Math.min(...group.products.map((product) => product.externalId)));
      const image = group.products.find((product) => product.image)?.image ?? null;
      for (const product of group.products) product.categoryId = generatedId;
      return {
        id: generatedId,
        parentId: group.sourceCategoryId,
        name: group.name,
        image,
        autoGenerated: true,
        sourceCategoryId: group.sourceCategoryId,
      };
    });
  categories.push(...generatedCategories);
  diagnostics.autoSubcategories = generatedCategories.length;
  diagnostics.groupedDirectProducts = generatedCategories.reduce((sum, category) => {
    const key = `${category.sourceCategoryId}: ${normalizeCategoryName(category.name)}`;
    return sum + (groups.get(key)?.products.length ?? 0);
  }, 0);

  return { categories, products, diagnostics };
}
export const newAswadOrderUuid = () => randomUUID();

function assertQuantity(qty, qtyValues) {
  if (!Number.isSafeInteger(qty) || qty < 1) throw new AswadError('Quantity must be a positive integer');
  if (qtyValues === null || qtyValues === undefined) {
    if (qty !== 1) throw new AswadError('This product only accepts quantity 1');
  } else if (Array.isArray(qtyValues)) {
    if (!qtyValues.map(Number).includes(qty)) throw new AswadError('Quantity is not one of the allowed values');
  } else {
    const min = Number(qtyValues.min);
    const max = Number(qtyValues.max);
    if (!Number.isFinite(min) || !Number.isFinite(max) || qty < min || qty > max) throw new AswadError('Quantity is outside the allowed range');
  }
}

/**
 * Pure builder for the documented order route. Nothing in the application sends it.
 * The caller stores one orderUuid per distinct order and passes the same one again for a retry.
 */
export function buildAswadOrderPath(product, { qty, orderUuid, fields = {} }) {
  if (!toId(product?.externalId)) throw new AswadError('Invalid product id');
  if (!product.available) throw new AswadError('Product is unavailable');
  if (!UUID_V4.test(String(orderUuid))) throw new AswadError('order_uuid must be a UUIDv4');
  assertQuantity(qty, product.qtyValues);
  const query = new URLSearchParams({ qty: String(qty), order_uuid: String(orderUuid) });
  for (const key of Object.keys(fields)) if (!product.params.includes(key)) throw new AswadError(`Unknown order field: ${key}`);
  for (const key of product.params) {
    const value = String(fields[key] ?? '').trim();
    if (!value || value.length > 256 || key === 'qty' || key === 'order_uuid') throw new AswadError(`Missing or invalid order field: ${key}`);
    query.set(key, value);
  }
  return `/client/api/newOrder/${product.externalId}/params?${query}`;
}
