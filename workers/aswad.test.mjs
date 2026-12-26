import test from 'node:test';
import assert from 'node:assert/strict';
import { aswadGet, fetchAswadCatalog, parseAswadCatalog, buildAswadOrderPath, newAswadOrderUuid } from './aswad-api-adapter.mjs';
import { resolveSource, syncAswadCatalog, toPublicProduct } from './aswad-catalog-sync.mjs';

// Fixture follows the shape in the ASWAD API docs; it is not a captured live response.
const payload = () => ({
  status: 'OK',
  categories_count: 3,
  products_count: 4,
  categories: [],
  flat_categories: [
    { id: 1, name: 'Games', parent_id: null, category_img: 'https://aswadtopup.com/c.png' },
    { id: 2, name: 'PUBG ASWAD TOP UP', parent_id: 1 },
    { id: 3, name: 'Lost', parent_id: 99 },
  ],
  products: [
    { id: 10, name: 'UC 60', price: 0.000016, currency: 'USD', category_id: 2, available: true, params: ['playerId'], qty_values: { min: 1, max: 5 }, image: 'https://aswadtopup.com/p.png', category_img: 'https://aswadtopup.com/c.png' },
    { id: 11, name: 'UC 325', price: '4.5', currency: 'USD', category_id: 2, available: 'no' },
    { id: 12, name: 'Orphan', price: 1, currency: 'USD', category_id: 3, available: true },
    { id: 13, name: 'Root direct product', price: 2, currency: 'USD', category_id: 1, available: true },
  ],
});

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });

test('ASWAD GET sends only the api-token header and retries 429', async () => {
  const calls = [];
  const delays = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url: String(url), init });
    return calls.length === 1 ? json({}, 429, { 'retry-after': '2' }) : json(payload());
  };
  await fetchAswadCatalog({ token: 'test-token', fetchImpl, sleep: async (ms) => delays.push(ms) });
  assert.equal(calls[0].url, 'https://aswadtopup.com/client/api/catalog');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers['api-token'], 'test-token');
  assert.deepEqual(delays, [2000]);
});

test('ASWAD errors do not contain the token and auth errors are not retried', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls += 1; return json({ status: 'ERROR', error_code: 123, message: 'test-token' }, 401); };
  await assert.rejects(aswadGet('/client/api/catalog', { token: 'test-token', fetchImpl }), (error) => /IP address/.test(error.message) && !error.message.includes('test-token'));
  assert.equal(calls, 1);
  await assert.rejects(aswadGet('/client/api/newOrder/1/params', { token: 't', fetchImpl }), /read-only/);
});

test('ASWAD parsing repairs orphan categories and retains only trusted supplier images', () => {
  const parsed = parseAswadCatalog(payload());
  assert.deepEqual(parsed.categories.map((c) => [c.id, c.parentId]), [[1, null], [2, 1], [3, null], [-1, 1], [-2, 2], [-3, 3]]);
  assert.equal(parsed.categories[0].image, 'https://aswadtopup.com/c.png');
  assert.equal(parsed.products[0].image, 'https://aswadtopup.com/p.png');
  assert.deepEqual(parsed.products.map((p) => [p.categoryId, p.sourceCategoryId, p.visible, p.available]), [[-2, 2, true, true], [-2, 2, true, false], [-3, 3, true, true], [-1, 1, true, true]]);
  assert.equal(parsed.diagnostics.unclassified, 0);
  assert.equal(parsed.diagnostics.orphanCategories, 1);
  assert.equal(parsed.diagnostics.promotedOrphans, 1);
  assert.equal(parsed.diagnostics.autoSubcategories, 3);
  assert.equal(parsed.diagnostics.groupedDirectProducts, 4);
  assert.equal(parsed.categories.find((category) => category.id === -1).name, 'خدمات أخرى');
  assert.doesNotMatch(JSON.stringify(parsed), /https:\/\/evil\.example/);
});


test('ASWAD nested tree repairs flat parent links and resolves products by unique category name', () => {
  const fixture = {
    status: 'OK', categories_count: 2, products_count: 2,
    categories: [{ id: 1, name: 'Games', categories: [{ id: 2, name: 'PUBG', categories: [], products: [{ id: 21, name: 'UC extra' }] }], products: [] }],
    flat_categories: [
      { id: 1, name: 'Games', parent_id: null },
      { id: 2, name: 'PUBG', parent_id: 999 },
    ],
    products: [
      { id: 20, name: 'UC', price: 1, currency: 'USD', category_id: 2, category_name: 'PUBG', available: true },
      { id: 21, name: 'UC extra', price: 2, currency: 'USD', category_id: 999, available: true },
    ],
  };
  const parsed = parseAswadCatalog(fixture);
  assert.deepEqual(parsed.categories.map((c) => [c.id, c.parentId]), [[1, null], [2, 1], [-2, 2]]);
  assert.deepEqual(parsed.products.map((p) => [p.categoryId, p.sourceCategoryId, p.visible]), [[-2, 2, true], [-2, 2, true]]);
  assert.equal(parsed.diagnostics.orphanCategories, 0);
  assert.equal(parsed.diagnostics.promotedOrphans, 0);
  assert.equal(parsed.diagnostics.unclassified, 0);
});

test('ASWAD parser rejects untrusted image hosts and never falls back to parent_id for a leaf category', () => {
  const fixture = {
    status: 'OK', categories_count: 2, products_count: 1,
    categories: [], flat_categories: [
      { id: 1, name: 'Root', parent_id: null },
      { id: 2, name: 'Leaf', parent_id: 1 },
    ],
    products: [{
      id: 30, name: 'Misclassified', price: 1, currency: 'USD',
      parent_id: 1, category_name: 'Missing leaf', available: true,
      image: 'https://evil.example/wrong.png', category_img: 'https://evil.example/wrong.png',
    }],
  };
  const parsed = parseAswadCatalog(fixture);
  assert.equal(parsed.products[0].categoryId, null);
  assert.equal(parsed.products[0].visible, false);
  assert.equal(parsed.products[0].image, null);
  assert.equal(parsed.categories[0].image, null);
  assert.equal(parsed.diagnostics.unclassified, 1);
});

test('ASWAD parsing rejects truncated, empty and duplicate catalogs', () => {
  assert.throws(() => parseAswadCatalog({ ...payload(), products_count: 9 }), /incomplete/);
  assert.throws(() => parseAswadCatalog({ status: 'OK', flat_categories: [], products: [] }), /empty/);
  const duplicate = payload();
  duplicate.products[1].id = 10;
  assert.throws(() => parseAswadCatalog(duplicate), /repeats product/);
});

function fakeDb() {
  const tables = { providers: [], provider_products: [], settings: [] };
  const touched = new Set();
  let nextId = 1;
  return {
    tables,
    touched,
    from(name) {
      touched.add(name);
      assert.ok(tables[name], `unexpected table ${name}`);
      const filters = [];
      const matches = (row) => filters.every((f) => f(row));
      let patch = null;
      let result = null;
      const query = {
        select: () => query,
        eq: (k, v) => { filters.push((r) => r[k] === v); return query; },
        in: (k, v) => { filters.push((r) => v.includes(r[k])); return query; },
        order: () => query,
        range: (from, to) => Promise.resolve({ data: tables[name].filter(matches).slice(from, to + 1), error: null }),
        maybeSingle: () => Promise.resolve({ data: tables[name].find(matches) ?? null, error: null }),
        single: () => Promise.resolve({ data: result, error: null }),
        insert: (row) => { result = { id: nextId++, ...row }; tables[name].push(result); return query; },
        update: (value) => { patch = value; return query; },
        upsert: (rows, { onConflict }) => {
          const keys = onConflict.split(',');
          for (const row of [rows].flat()) {
            const found = tables[name].find((r) => keys.every((k) => r[k] === row[k]));
            if (found) Object.assign(found, row);
            else tables[name].push({ id: nextId++, raw_meta: {}, ...row });
          }
          return Promise.resolve({ error: null });
        },
        then: (resolve) => {
          if (patch) tables[name].filter(matches).forEach((r) => Object.assign(r, patch));
          resolve({ error: null });
        },
      };
      return query;
    },
  };
}

test('ASWAD sync is idempotent, isolated from TAIM tables and keeps admin overrides', async () => {
  const db = fakeDb();
  await syncAswadCatalog(db, parseAswadCatalog(payload()));
  const row = db.tables.provider_products.find((r) => r.external_product_id === '10');
  row.raw_meta = { taim_image_url: 'https://taim.example/img.png', taim_price_usd: 2.5 };

  const next = payload();
  next.products[0].price = 9;
  next.products.splice(1, 1);
  next.products_count = next.products.length;
  const snapshot = await syncAswadCatalog(db, parseAswadCatalog(next));

  assert.equal(db.tables.providers.length, 1);
  assert.equal(db.tables.providers[0].active, false);
  assert.equal(db.tables.provider_products.length, 4);
  assert.equal(db.tables.settings.length, 1);
  assert.equal(snapshot.counts.removed, 1);
  assert.equal(db.tables.provider_products.find((r) => r.external_product_id === '11').active, false);
  assert.equal(row.cost_price, 9);
  assert.equal(row.raw_catalog.categoryId, -2);
  assert.equal(row.raw_catalog.sourceCategoryId, 2);
  assert.equal(row.raw_catalog.image, 'https://aswadtopup.com/p.png');
  assert.equal(row.raw_meta.categoryId, -2);
  assert.equal(row.raw_meta.sourceCategoryId, 2);
  assert.equal(row.raw_meta.cost, 9);
  assert.equal(row.raw_meta.taim_image_url, 'https://taim.example/img.png');
  assert.equal(row.raw_meta.taim_price_usd, 2.5);
  assert.deepEqual([...db.touched].sort(), ['provider_products', 'providers', 'settings']);
});

test('ASWAD public view hides supplier cost and prefers TAIM image overrides', () => {
  const row = { external_product_id: '10', name: 'x', cost_price: 3, raw_catalog: { cost: 3, available: true, categoryId: 2, image: 'https://aswadtopup.com/p.png' }, raw_meta: {} };
  const view = toPublicProduct(row);
  assert.deepEqual(view, { id: '10', name: 'x', categoryId: 2, available: true, image: 'https://aswadtopup.com/p.png', price: null });
  const overridden = toPublicProduct({ ...row, raw_meta: { taim_image_url: 'https://taim.example/custom.png' } });
  assert.equal(overridden.image, 'https://taim.example/custom.png');
  for (const value of [undefined, '', 'taim', 'ASWAD', 'both']) assert.equal(resolveSource(value), 'taim');
  assert.equal(resolveSource('aswad'), 'aswad');
});

test('ASWAD order path needs a UUIDv4 and reuses it for retries of the same order', () => {
  const [product] = parseAswadCatalog(payload()).products;
  const orderUuid = newAswadOrderUuid();
  const build = (extra) => buildAswadOrderPath(product, { qty: 1, orderUuid, fields: { playerId: '123' }, ...extra });
  assert.equal(build(), build());
  assert.equal(build(), `/client/api/newOrder/10/params?qty=1&order_uuid=${orderUuid}&playerId=123`);
  assert.notEqual(newAswadOrderUuid(), orderUuid);
  assert.throws(() => build({ orderUuid: 'abc' }), /UUIDv4/);
  assert.throws(() => build({ qty: 6 }), /range/);
  assert.throws(() => build({ fields: {} }), /playerId/);
});
