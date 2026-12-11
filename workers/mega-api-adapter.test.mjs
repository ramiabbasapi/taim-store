import test from 'node:test';
import assert from 'node:assert/strict';
import { executeMegaOrder, checkMegaOrder } from './mega-api-adapter.mjs';

const provider = {
  adapter_code: 'mega_api',
  base_url: 'https://mega-game.net',
  secret_ref: 'TAIM_TEST_MEGA_TOKEN',
};

const order = {
  id: 7,
  order_no: 'TS-ABC123',
  target: '123456789',
  qty: 1,
  recipient: { Player_ID: '123456789' },
  dynamic_fields: { Player_ID: '123456789' },
};

const product = {
  required_fields: [{ key: 'Player_ID', type: 'string', required: true }],
  optional_fields: [],
};

const providerProduct = { external_product_id: '1' };
const uuid = '550e8400-e29b-41d4-a716-446655440000';

test('MEGA create sends apiToken, qty, dynamic fields and stable UUID as GET query', async () => {
  const previousToken = process.env.TAIM_TEST_MEGA_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.TAIM_TEST_MEGA_TOKEN = 'test-token';
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: new URL(url), init };
    return new Response(JSON.stringify({
      error: true,
      message: 'هذا الطلب موجود بالفعل',
      data: { order_number: 'ORD-1', amount: '1.00', status: 'processing' },
    }), { status: 201, headers: { 'content-type': 'application/json' } });
  };
  try {
    const result = await executeMegaOrder({ provider, order, product, providerProduct, requestUuid: uuid });
    assert.equal(result.outcome, 'pending');
    assert.equal(result.externalRef, 'ORD-1');
    assert.equal(captured.url.pathname, '/api/fastapi/requestorder/1/params');
    assert.equal(captured.url.searchParams.get('qty'), '1');
    assert.equal(captured.url.searchParams.get('Player_ID'), '123456789');
    assert.equal(captured.url.searchParams.get('uuid'), uuid);
    assert.equal(captured.init.method, 'GET');
    assert.equal(captured.init.headers.apiToken, 'test-token');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousToken === undefined) delete process.env.TAIM_TEST_MEGA_TOKEN;
    else process.env.TAIM_TEST_MEGA_TOKEN = previousToken;
  }
});

test('MEGA status polling maps completed orders to completed outcome', async () => {
  const previousToken = process.env.TAIM_TEST_MEGA_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.TAIM_TEST_MEGA_TOKEN = 'test-token';
  let requested;
  globalThis.fetch = async (url) => {
    requested = new URL(url);
    return new Response(JSON.stringify({
      error: false,
      data: { orders: [{ order_number: 'ORD-2', status: 'completed', codes: ['A'], notes: ['ok'] }] },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const result = await checkMegaOrder({ provider, externalRef: 'ORD-2', requestUuid: uuid });
    assert.equal(requested.pathname, '/api/fastapi/checkorders');
    assert.equal(requested.searchParams.get('order_ids'), 'ORD-2');
    assert.equal(result.outcome, 'completed');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousToken === undefined) delete process.env.TAIM_TEST_MEGA_TOKEN;
    else process.env.TAIM_TEST_MEGA_TOKEN = previousToken;
  }
});

test('MEGA rate limit response respects retry_after', async () => {
  const previousToken = process.env.TAIM_TEST_MEGA_TOKEN;
  const previousFetch = globalThis.fetch;
  process.env.TAIM_TEST_MEGA_TOKEN = 'test-token';
  globalThis.fetch = async () => new Response(JSON.stringify({
    status: false, message: 'Too many requests', retry_after: 60,
  }), { status: 429, headers: { 'content-type': 'application/json' } });
  try {
    const result = await executeMegaOrder({ provider, order, product, providerProduct, requestUuid: uuid });
    assert.equal(result.outcome, 'failed');
    assert.equal(result.retryable, true);
    assert.equal(result.retryDelaySeconds, 60);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousToken === undefined) delete process.env.TAIM_TEST_MEGA_TOKEN;
    else process.env.TAIM_TEST_MEGA_TOKEN = previousToken;
  }
});
