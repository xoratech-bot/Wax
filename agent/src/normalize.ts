// Product URL normalization and hashing. Contract: docs/INTERFACES.md section 2.
import { createHash } from 'node:crypto';

export function normalizeUrl(input: string): string {
  const url = new URL(input.trim());
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (!local) {
    // Local demo store keeps http and its port; public pages use HTTPS on the default port.
    url.protocol = 'https:';
    url.port = '';
  }
  url.hostname = url.hostname.toLowerCase();
  url.hash = '';
  url.search = '';

  let path = url.pathname;
  if (path.length > 1 && path.endsWith('/')) path = path.replace(/\/+$/, '');
  return `${url.protocol}//${url.host}${path}`;
}

/** sha256(utf8(normalizedUrl)) as 64 lowercase hex chars. */
export function productHash(normalizedUrl: string): string {
  return createHash('sha256').update(normalizedUrl, 'utf8').digest('hex');
}
