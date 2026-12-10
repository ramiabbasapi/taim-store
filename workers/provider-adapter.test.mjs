import test from 'node:test';
import assert from 'node:assert/strict';
import { executeProviderOrder } from './provider-adapter.mjs';

test('refuses non-HTTPS provider URLs in production', async () => {
  const old = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await assert.rejects(() => executeProviderOrder({
      provider: { adapter_code: 'generic_http', base_url: 'http://example.com', request_config: { order_endpoint: '/order' }, auth_type: 'none' },
      order: { id: 1, target: '123456', qty: 1 }, product: { provider_field_map: { player: 'order.target' } }, providerProduct: null,
    }), /HTTPS/);
  } finally { process.env.NODE_ENV = old; }
});

test('requires a relative provider endpoint', async () => {
  await assert.rejects(() => executeProviderOrder({
    provider: { adapter_code: 'generic_http', base_url: 'https://provider.example', request_config: { order_endpoint: 'https://evil.example/order' }, auth_type: 'none' },
    order: { id: 1 }, product: {}, providerProduct: null,
  }), /relative path/);
});

test('does not silently support unimplemented auth modes', async () => {
  const previous = process.env.TAIM_TEST_OAUTH_SECRET;
  process.env.TAIM_TEST_OAUTH_SECRET = 'test-only-secret';
  try {
    await assert.rejects(() => executeProviderOrder({
      provider: { adapter_code: 'generic_http', base_url: 'https://provider.example', request_config: { order_endpoint: '/order' }, auth_type: 'oauth2', secret_ref: 'TAIM_TEST_OAUTH_SECRET' },
      order: { id: 1 }, product: { provider_field_map: { player: 'order.target' } }, providerProduct: null,
    }), /not implemented/);
  } finally {
    if (previous === undefined) delete process.env.TAIM_TEST_OAUTH_SECRET;
    else process.env.TAIM_TEST_OAUTH_SECRET = previous;
  }
});

test('maps an order and accepts only an explicit success response', async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: String(url), options };
    return new Response(JSON.stringify({ status: 'completed', order_id: 'EXT-42' }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const result = await executeProviderOrder({
      provider: {
        id: 2, adapter_code: 'generic_http', base_url: 'https://provider.example/api', auth_type: 'none',
        supports_idempotency: true,
        request_config: { order_endpoint: '/orders', idempotency_header: 'Idempotency-Key', response_external_id_path: 'order_id', field_map: { player_id: 'order.target', units: 'order.qty' } },
      },
      order: { id: 42, target: 'player-1', qty: 3 },
      product: { provider_field_map: { player_id: 'order.target', units: 'order.qty' } },
      providerProduct: null,
    });
    assert.equal(result.outcome, 'completed');
    assert.equal(result.externalRef, 'EXT-42');
    assert.deepEqual(JSON.parse(captured.options.body), { player_id: 'player-1', units: 3 });
    assert.equal(captured.options.headers['Idempotency-Key'], 'taim-order-42');
  } finally { globalThis.fetch = originalFetch; }
});

test('classifies a network failure as ambiguous rather than retryable', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('socket hang up'); };
  try {
    const result = await executeProviderOrder({
      provider: { adapter_code: 'generic_http', base_url: 'https://provider.example', auth_type: 'none', request_config: { order_endpoint: '/orders' } },
      order: { id: 7, target: '123456', qty: 1 },
      product: { provider_field_map: { player: 'order.target' } }, providerProduct: null,
    });
    assert.equal(result.outcome, 'ambiguous');
  } finally { globalThis.fetch = originalFetch; }
});

test('validates required product fields before making a provider request', async () => {
  await assert.rejects(() => executeProviderOrder({
    provider: { adapter_code: 'generic_http', base_url: 'https://provider.example', auth_type: 'none', request_config: { order_endpoint: '/orders' } },
    order: { id: 8, target: '123456', qty: 1, recipient: {} },
    product: { required_fields: [{ key: 'server', type: 'string', required: true }], provider_field_map: { server: 'order.recipient.server' } },
    providerProduct: null,
  }), /Missing required product field: server/);
});

test('requires a secret reference for authenticated providers', async () => {
  await assert.rejects(() => executeProviderOrder({
    provider: { adapter_code: 'generic_http', base_url: 'https://provider.example', auth_type: 'bearer', request_config: { order_endpoint: '/orders' } },
    order: { id: 9, target: '123456', qty: 1 },
    product: { provider_field_map: { player: 'order.target' } }, providerProduct: null,
  }), /credentials are not configured/);
});

test('applies optional field defaults to the mapped request', async () => {
  const originalFetch = globalThis.fetch;
  let body;
  globalThis.fetch = async (_url, options) => {
    body = JSON.parse(options.body);
    return new Response(JSON.stringify({ status: 'success' }), { status: 200 });
  };
  try {
    const result = await executeProviderOrder({
      provider: { adapter_code: 'generic_http', base_url: 'https://provider.example', auth_type: 'none', request_config: { order_endpoint: '/orders', field_map: { server: 'order.recipient.server' } } },
      order: { id: 11, target: '123456', qty: 1, recipient: {} },
      product: { optional_fields: [{ key: 'server', type: 'string', default_value: 'global' }] },
      providerProduct: null,
    });
    assert.equal(result.outcome, 'completed');
    assert.deepEqual(body, { server: 'global' });
  } finally { globalThis.fetch = originalFetch; }
});


test('uses the dedicated response_config saved by the provider admin form', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ result: { state: 'done', reference: 'R-900' } }), { status: 200 });
  try {
    const result = await executeProviderOrder({
      provider: { adapter_code: 'generic_http', base_url: 'https://provider.example', auth_type: 'none',
        request_config: { order_endpoint: '/orders' },
        response_config: { status_path: 'result.state', external_id_path: 'result.reference', success_values: ['done'] } },
      order: { id: 90, target: '123456', qty: 1 },
      product: { provider_field_map: { player: 'order.target' } }, providerProduct: null,
    });
    assert.equal(result.outcome, 'completed');
    assert.equal(result.externalRef, 'R-900');
  } finally { globalThis.fetch = originalFetch; }
});


test('supports GET providers by encoding mapped fields as query parameters without a body', async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = { url: new URL(String(url)), options };
    return new Response(JSON.stringify({ status: 'completed', order_id: 'MEGA-1' }), { status: 200 });
  };
  try {
    const result = await executeProviderOrder({
      provider: {
        adapter_code: 'generic_http', base_url: 'https://provider.example', auth_type: 'none',
        request_config: { order_endpoint: '/api/order', method: 'GET', field_map: { product_id: 'provider_product.id', qty: 'order.qty', uuid: 'order.order_no' } },
        response_config: { status_path: 'status', external_id_path: 'order_id', success_values: ['completed'] },
      },
      order: { id: 12, order_no: 'stable-uuid', target: '123456', qty: 2 },
      product: {}, providerProduct: { id: 77 },
    });
    assert.equal(result.outcome, 'completed');
    assert.equal(captured.options.method, 'GET');
    assert.equal(captured.options.body, undefined);
    assert.equal(captured.url.pathname, '/api/order');
    assert.equal(captured.url.searchParams.get('product_id'), '77');
    assert.equal(captured.url.searchParams.get('qty'), '2');
    assert.equal(captured.url.searchParams.get('uuid'), 'stable-uuid');
  } finally { globalThis.fetch = originalFetch; }
});
