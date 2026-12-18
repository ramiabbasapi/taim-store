import test from 'node:test';
import assert from 'node:assert/strict';
import { executeAlzaeemOrder, checkAlzaeemOrder, requestAlzaeemApi } from './alzaeem-api-adapter.mjs';

const provider = { adapter_code: 'alzaeem_api', base_url: 'https://api.alzaeemstore.com', secret_ref: 'TAIM_TEST_ALZAEEM_TOKEN', request_config: {} };
const uuid = '550e8400-e29b-41d4-a716-446655440000';
const order = { id: 8, target: '', qty: 2, recipient: { 'معرف اللاعب': 'player-1' }, dynamic_fields: {} };
const product = { required_fields: [{ key: 'معرف اللاعب', label_ar: 'معرف اللاعب', required: true }], optional_fields: [], provider_field_map: {} };
const providerProduct = { external_product_id: '512', raw_catalog: { params: ['معرف اللاعب'], qty_values: { min: 1, max: 5000 } } };

function withEnvAndFetch(fetchImpl, fn) {
  const oldToken = process.env.TAIM_TEST_ALZAEEM_TOKEN;
  const oldFetch = globalThis.fetch;
  process.env.TAIM_TEST_ALZAEEM_TOKEN = 'test-token';
  globalThis.fetch = fetchImpl;
  return Promise.resolve().then(fn).finally(() => {
    globalThis.fetch = oldFetch;
    if (oldToken === undefined) delete process.env.TAIM_TEST_ALZAEEM_TOKEN;
    else process.env.TAIM_TEST_ALZAEEM_TOKEN = oldToken;
  });
}

test('Alzaeem sends api-token and creates order with qty, ordered params and UUID v4', async () => {
  await withEnvAndFetch(async (url, init) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/client/api/newOrder/512/params');
    assert.equal(parsed.searchParams.get('qty'), '2');
    assert.equal(parsed.searchParams.get('معرف اللاعب'), 'player-1');
    assert.equal(parsed.searchParams.get('order_uuid'), uuid);
    assert.equal(init.method, 'GET');
    assert.equal(init.headers['api-token'], 'test-token');
    return new Response(JSON.stringify({ status: 'OK', data: { order_id: 'ID-1', status: 'wait', price: 1.784 } }), { status: 200 });
  }, async () => {
    const result = await executeAlzaeemOrder({ provider, order, product, providerProduct, requestUuid: uuid });
    assert.equal(result.outcome, 'pending');
    assert.equal(result.externalRef, 'ID-1');
  });
});

test('Alzaeem accepts and transmits quantities above PostgreSQL int4 range', async () => {
  const largeQty = 5000000000;
  const largeProviderProduct = { external_product_id: '512', raw_catalog: { params: ['معرف اللاعب'], qty_values: [largeQty] } };
  await withEnvAndFetch(async (url) => {
    assert.equal(new URL(url).searchParams.get('qty'), String(largeQty));
    return new Response(JSON.stringify({ status: 'OK', data: { order_id: 'ID-LARGE', status: 'wait', price: 100 } }), { status: 200 });
  }, async () => {
    const result = await executeAlzaeemOrder({
      provider, order: { ...order, qty: largeQty }, product, providerProduct: largeProviderProduct, requestUuid: uuid,
    });
    assert.equal(result.outcome, 'pending');
    assert.equal(result.externalRef, 'ID-LARGE');
  });
});

test('Alzaeem rejects a non-v4 UUID before sending a request', async () => {
  await withEnvAndFetch(async () => { throw new Error('must not fetch'); }, async () => {
    await assert.rejects(() => executeAlzaeemOrder({ provider, order, product, providerProduct, requestUuid: 'not-a-uuid' }), /UUID v4/);
  });
});

test('Alzaeem treats accepted status as completed and rejected status as failed', async () => {
  await withEnvAndFetch(async () => new Response(JSON.stringify({ status: 'OK', data: { order_id: 'ID-2', status: 'accept' } }), { status: 200 }), async () => {
    const result = await executeAlzaeemOrder({ provider, order, product, providerProduct, requestUuid: uuid });
    assert.equal(result.outcome, 'completed');
  });
  await withEnvAndFetch(async () => new Response(JSON.stringify({ status: 'OK', data: { order_id: 'ID-3', status: 'reject' } }), { status: 200 }), async () => {
    const result = await executeAlzaeemOrder({ provider, order, product, providerProduct, requestUuid: uuid });
    assert.equal(result.outcome, 'failed');
  });
});

test('Alzaeem checks order by external ID and by UUID safely', async () => {
  await withEnvAndFetch(async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/client/api/check');
    assert.equal(parsed.searchParams.get('orders'), '[ID-1]');
    return new Response(JSON.stringify({ status: 'OK', data: [{ order_id: 'ID-1', status: 'accept' }] }), { status: 200 });
  }, async () => {
    const result = await checkAlzaeemOrder({ provider, externalRef: 'ID-1', requestUuid: uuid });
    assert.equal(result.outcome, 'completed');
  });
  await withEnvAndFetch(async (url) => {
    const parsed = new URL(url);
    assert.equal(parsed.searchParams.get('orders'), '[' + uuid + ']');
    assert.equal(parsed.searchParams.get('uuid'), '1');
    return new Response(JSON.stringify({ status: 'OK', data: [] }), { status: 200 });
  }, async () => {
    const result = await checkAlzaeemOrder({ provider, externalRef: null, requestUuid: uuid });
    assert.equal(result.outcome, 'not_found');
  });
});

test('Alzaeem maps insufficient balance to definitive failure and retry-after to one-minute retry', async () => {
  await withEnvAndFetch(async () => new Response(JSON.stringify({ code: 100, msg: 'Insufficient balance' }), { status: 200 }), async () => {
    const result = await executeAlzaeemOrder({ provider, order, product, providerProduct, requestUuid: uuid });
    assert.equal(result.outcome, 'failed');
    assert.equal(result.retryable, false);
  });
  await withEnvAndFetch(async () => new Response(JSON.stringify({ code: 111, msg: 'Retry after one minute' }), { status: 200 }), async () => {
    const result = await executeAlzaeemOrder({ provider, order, product, providerProduct, requestUuid: uuid });
    assert.equal(result.outcome, 'failed');
    assert.equal(result.retryable, true);
    assert.equal(result.retryDelaySeconds, 60);
  });
});

test('Alzaeem rejects quantities outside provider limits', async () => {
  await withEnvAndFetch(async () => { throw new Error('must not fetch'); }, async () => {
    await assert.rejects(() => executeAlzaeemOrder({
      provider, order: { ...order, qty: 6000 }, product, providerProduct, requestUuid: uuid,
    }), /outside the provider min\/max range/);
  });
});

test('Alzaeem profile request uses the exact documented token header', async () => {
  await withEnvAndFetch(async (url, init) => {
    assert.equal(new URL(url).pathname, '/client/api/profile');
    assert.equal(init.headers['api-token'], 'test-token');
    return new Response(JSON.stringify({ balance: '12450.250', email: 'merchant@example.com' }), { status: 200 });
  }, async () => {
    const result = await requestAlzaeemApi(provider, '/client/api/profile');
    assert.equal(result.data.balance, '12450.250');
    assert.equal(result.response.ok, true);
  });
});
