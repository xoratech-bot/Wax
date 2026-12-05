export type StoreId = 'demo';

const DEMO_HOSTS = new Set(['demo.wax.pages.dev', 'localhost', '127.0.0.1']);
const configuredDemoHost = process.env.DEMO_STORE_HOST?.toLowerCase();

export function storeForUrl(value: string): StoreId | null {
  const host = new URL(value).hostname.toLowerCase();
  return DEMO_HOSTS.has(host) || host === configuredDemoHost ? 'demo' : null;
}
