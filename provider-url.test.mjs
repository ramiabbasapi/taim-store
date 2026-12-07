import test from 'node:test';
import assert from 'node:assert/strict';
import { assertSafeProviderBaseUrl } from './provider-url.mjs';

test('accepts a public HTTPS provider hostname', () => {
  assert.equal(assertSafeProviderBaseUrl('https://api.vendor.example').hostname, 'api.vendor.example');
});

test('rejects local and internal hostnames', () => {
  for (const host of ['https://localhost', 'https://db.local', 'https://service.internal']) {
    assert.throws(() => assertSafeProviderBaseUrl(host), /local or internal/);
  }
});

test('rejects IP literals, including private and public IPv4/IPv6 addresses', () => {
  for (const host of ['https://127.0.0.1', 'https://10.1.2.3', 'https://172.20.1.2', 'https://192.168.1.5', 'https://169.254.169.254', 'https://100.64.0.1', 'https://[::1]', 'https://[2606:4700:4700::1111]']) {
    assert.throws(() => assertSafeProviderBaseUrl(host), /IP literal/);
  }
});

test('rejects insecure URLs and URL credentials', () => {
  assert.throws(() => assertSafeProviderBaseUrl('http://api.vendor.example'), /HTTPS/);
  assert.throws(() => assertSafeProviderBaseUrl('https://user:pass@api.vendor.example'), /credentials/);
});

test('rejects query strings and fragments in provider base URL', () => {
  assert.throws(() => assertSafeProviderBaseUrl('https://api.vendor.example?token=x'), /query/);
  assert.throws(() => assertSafeProviderBaseUrl('https://api.vendor.example/#fragment'), /fragment/);
});
