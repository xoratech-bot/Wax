import 'server-only';
import type { AffiliateEvent, Order, OrderStatus, Product } from './types';

interface Store {
  listProducts(): Promise<Product[]>;
  getProduct(slug: string): Promise<Product | null>;
  setPrice(id: string, price: number): Promise<Product | null>;
  resetPrices(): Promise<void>;
  getOrder(orderNo: string): Promise<Order | null>;
  listOrders(limit: number): Promise<Order[]>;
  setOrderStatus(orderNo: string, status: OrderStatus): Promise<Order | null>;
  affiliateEvents(orderRefHashes: string[]): Promise<AffiliateEvent[]>;
  insertAffiliateEvent(event: AffiliateEvent): Promise<void>;
}

class WaxApiError extends Error {
  constructor(
    readonly status: number,
    method: string,
    path: string,
    body: string,
  ) {
    super(`Wax API ${method} ${path} failed (${status}): ${body}`);
    this.name = 'WaxApiError';
  }
}

function apiBase(): string {
  const url = process.env.WAX_API_URL ?? process.env.NEXT_PUBLIC_API_URL;
  if (!url) throw new Error('WAX_API_URL or NEXT_PUBLIC_API_URL must point to the Wax API');
  return url.replace(/\/+$/, '');
}

async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown; admin?: boolean } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.admin) {
    const token = process.env.DEMO_STORE_API_TOKEN;
    if (!token) throw new Error('DEMO_STORE_API_TOKEN is required for demo-store admin operations');
    headers['x-demo-admin-token'] = token;
  }
  const response = await fetch(`${apiBase()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new WaxApiError(response.status, options.method ?? 'GET', path, text);
  }
  return (text ? JSON.parse(text) : null) as T;
}

class ApiStore implements Store {
  listProducts() {
    return apiRequest<Product[]>('/v1/demo/products');
  }

  async getProduct(slug: string) {
    try {
      return await apiRequest<Product>(`/v1/demo/products/${encodeURIComponent(slug)}`);
    } catch (error) {
      if (error instanceof WaxApiError && error.status === 404) return null;
      throw error;
    }
  }

  async setPrice(id: string, price: number) {
    try {
      return await apiRequest<Product>(`/v1/demo/admin/products/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { price },
        admin: true,
      });
    } catch (error) {
      if (error instanceof WaxApiError && error.status === 404) return null;
      throw error;
    }
  }

  async resetPrices() {
    await apiRequest<Product[]>('/v1/demo/admin/reset', { method: 'POST', admin: true });
  }

  async getOrder(orderNo: string) {
    try {
      return await apiRequest<Order>(`/v1/demo/orders/${encodeURIComponent(orderNo)}`);
    } catch (error) {
      if (error instanceof WaxApiError && error.status === 404) return null;
      throw error;
    }
  }

  listOrders(limit: number) {
    return apiRequest<Order[]>(`/v1/demo/admin/orders?limit=${encodeURIComponent(String(limit))}`, {
      admin: true,
    });
  }

  async setOrderStatus(orderNo: string, status: OrderStatus) {
    try {
      return await apiRequest<Order>(
        `/v1/demo/admin/orders/${encodeURIComponent(orderNo)}`,
        { method: 'PATCH', body: { status }, admin: true },
      );
    } catch (error) {
      if (error instanceof WaxApiError && error.status === 404) return null;
      throw error;
    }
  }

  affiliateEvents(orderRefHashes: string[]) {
    if (orderRefHashes.length === 0) return Promise.resolve([]);
    const hashes = orderRefHashes.map(encodeURIComponent).join(',');
    return apiRequest<AffiliateEvent[]>(`/v1/demo/admin/affiliate-events?hashes=${hashes}`, {
      admin: true,
    });
  }

  async insertAffiliateEvent(event: AffiliateEvent) {
    await apiRequest<AffiliateEvent>('/v1/demo/admin/affiliate-events', {
      method: 'POST',
      body: event,
      admin: true,
    });
  }
}

let store: Store | undefined;

export function db(): Store {
  store ??= new ApiStore();
  return store;
}

export function storageKind(): 'Wax API' {
  return 'Wax API';
}

export async function placeOrder(slug: string, affiliate: string | null): Promise<Order | null> {
  try {
    const order = await apiRequest<Order>('/v1/demo/orders', {
      method: 'POST',
      body: { slug, affiliate },
    });
    const { syncOrders } = await import('./affiliate');
    await syncOrders([order]);
    return order;
  } catch (error) {
    if (error instanceof WaxApiError && error.status === 404) return null;
    throw error;
  }
}
