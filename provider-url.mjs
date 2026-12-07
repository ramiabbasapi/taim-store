import { isIP } from 'node:net';

/**
 * Rejects URL forms commonly used for SSRF. DNS resolution/egress filtering must
 * still be enforced by the deployment because hostnames can resolve privately.
 */
export function assertSafeProviderBaseUrl(value, { allowHttpLocal = false } = {}) {
  let url;
  try { url = new URL(value); } catch { throw new Error('Provider base_url must be a valid absolute URL'); }
  if (url.username || url.password || url.search || url.hash) throw new Error('Provider base_url must not contain credentials, query, or fragment');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const localName = host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal');
  if (url.protocol !== 'https:') {
    if (!(allowHttpLocal && url.protocol === 'http:' && host === 'localhost')) throw new Error('Provider base_url must use HTTPS');
  }
  if (localName) {
    if (allowHttpLocal && host === 'localhost') return url;
    throw new Error('Provider base_url cannot target a local or internal hostname');
  }
  if (isIP(host)) throw new Error('Provider base_url must use a public hostname, not an IP literal');
  if (!host.includes('.')) throw new Error('Provider base_url must use a public fully-qualified hostname');
  return url;
}
