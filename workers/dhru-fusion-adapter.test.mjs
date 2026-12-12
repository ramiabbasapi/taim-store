import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDhruOrder, dhruRequest, executeDhruOrder, normalizeDhruServices } from './dhru-fusion-adapter.mjs';

const provider = { adapter_code: 'dhru_fusion', base_url: 'https://server.example', secret_ref: 'TAIM_TEST_HALABTECH_KEY', request_config: { username: 'test-user', api_endpoint: '/api/index.php', timeout_ms: 5000 } };
const order = { id: 21, target: '356789012345678', qty: 1, recipient: { network: 'Global' }, dynamic_fields: { model: 'iPhone 14' } };
const product = { required_fields: [{ key: 'network', type: 'string', required: true }] };
const providerProduct = { external_product_id: '44' };

function decodeParameters(form) {
  return JSON.parse(Buffer.from(form.get('parameters'), 'base64').toString('utf8'));
}

test('Dhru sends POST form credentials and base64 JSON parameters', async () => {
  const previousKey = process.env.TAIM_TEST_HALABTECH_KEY;
  const previousFetch = globalThis.fetch;
  process.env.TAIM_TEST_HALABTECH_KEY = 'test-access-key';
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: new URL(url), init };
    return new Response(JSON.stringify({ SUCCESS: [{ CREDIT: '10.00', CURRENCY: 'USD' }] }), { status: 200 });
  };
  try {
    const result = await dhruRequest(provider, 'accountinfo');
    const form = new URLSearchParams(captured.init.body);
    assert.equal(result.ok, true);
    assert.equal(captured.url.pathname, '/api/index.php');
    assert.equal(captured.init.method, 'POST');
    assert.equal(form.get('username'), 'test-user');
    assert.equal(form.get('apiaccesskey'), 'test-access-key');
    assert.equal(form.get('action'), 'accountinfo');
    assert.deepEqual(decodeParameters(form), {});
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.TAIM_TEST_HALABTECH_KEY;
    else process.env.TAIM_TEST_HALABTECH_KEY = previousKey;
  }
});

test('normalizes grouped Dhru service lists and retains service metadata', () => {
  const services = normalizeDhruServices({ SUCCESS: [{ LIST: { 'Apple Services': [{ SERVICEID: 44, SERVICENAME: 'iPhone service', CREDIT: '2.5', MINQNT: '1', MAXQNT: '5' }] } }] });
  assert.equal(services.length, 1);
  assert.equal(String(services[0].SERVICEID), '44');
  assert.equal(services[0].SERVICENAME, 'iPhone service');
  assert.equal(services[0].CREDIT, '2.5');
});

test('places a Dhru order with SERVICEID, IMEI and base64 customfield', async () => {
  const previousKey = process.env.TAIM_TEST_HALABTECH_KEY;
  const previousFetch = globalThis.fetch;
  process.env.TAIM_TEST_HALABTECH_KEY = 'test-access-key';
  let sent;
  globalThis.fetch = async (_url, init) => {
    sent = new URLSearchParams(init.body);
    return new Response(JSON.stringify({ SUCCESS: [{ REFERENCEID: 'REF-100', STATUS: 0 }] }), { status: 200 });
  };
  try {
    const result = await executeDhruOrder({ provider, order, product, providerProduct });
    const parameters = decodeParameters(sent);
    assert.equal(result.outcome, 'pending');
    assert.equal(result.externalRef, 'REF-100');
    assert.equal(sent.get('action'), 'placeimeiorder');
    assert.equal(parameters.ID, '44');
    assert.equal(parameters.IMEI, order.target);
    assert.deepEqual(JSON.parse(Buffer.from(parameters.customfield, 'base64').toString('utf8')), { network: 'Global', model: 'iPhone 14' });
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.TAIM_TEST_HALABTECH_KEY;
    else process.env.TAIM_TEST_HALABTECH_KEY = previousKey;
  }
});

test('polls Dhru reference and classifies completed status', async () => {
  const previousKey = process.env.TAIM_TEST_HALABTECH_KEY;
  const previousFetch = globalThis.fetch;
  process.env.TAIM_TEST_HALABTECH_KEY = 'test-access-key';
  let sent;
  globalThis.fetch = async (_url, init) => {
    sent = new URLSearchParams(init.body);
    return new Response(JSON.stringify({ SUCCESS: [{ STATUS: 4, CODE: 'Unlocked' }] }), { status: 200 });
  };
  try {
    const result = await checkDhruOrder({ provider, externalRef: 'REF-100' });
    assert.equal(sent.get('action'), 'getimeiorder');
    assert.deepEqual(decodeParameters(sent), { ID: 'REF-100' });
    assert.equal(result.outcome, 'completed');
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.TAIM_TEST_HALABTECH_KEY;
    else process.env.TAIM_TEST_HALABTECH_KEY = previousKey;
  }
});

test('does not make a request when the provider API key is absent', async () => {
  const previousKey = process.env.TAIM_TEST_HALABTECH_KEY;
  delete process.env.TAIM_TEST_HALABTECH_KEY;
  try {
    await assert.rejects(() => dhruRequest(provider, 'accountinfo'), /Missing provider credential/);
  } finally {
    if (previousKey !== undefined) process.env.TAIM_TEST_HALABTECH_KEY = previousKey;
  }
});
