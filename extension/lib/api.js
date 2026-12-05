// Wax API client. Tokens stay in extension storage and are never exposed to page content.

const SESSION_KEY = 'session';

export class ApiError extends Error {
  constructor(status, code, message, body) {
    super(message);
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

/**
 * @param {{ url: string, fetch: typeof fetch, storage: { get(k): Promise<any>, set(k, v): Promise<void>, remove(k): Promise<void> }, now?: () => number }} deps
 */
export function createApi({ url, fetch, storage, now = () => Date.now() }) {
  const nowS = () => Math.floor(now() / 1000);

  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    const res = await fetch(`${url}${path}`, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = { message: text };
    }
    if (!res.ok) {
      const code = data?.error ?? data?.error_code ?? data?.code ?? `http_${res.status}`;
      const message = data?.message ?? data?.msg ?? `HTTP ${res.status}`;
      throw new ApiError(res.status, String(code), String(message), data);
    }
    return { status: res.status, data };
  }

  function toSession(data) {
    const expiresAt = typeof data.expires_at === 'string' ? Date.parse(data.expires_at) / 1000 : Number(data.expires_at);
    return {
      access_token: data.access_token,
      expires_at: Number.isFinite(expiresAt) ? Math.floor(expiresAt) : nowS() + 30 * 24 * 60 * 60,
      user: { id: data.user?.id, email: data.user?.email },
    };
  }

  async function session() {
    const current = await storage.get(SESSION_KEY);
    if (!current?.access_token) return null;
    if (!Number.isFinite(current.expires_at) || current.expires_at <= nowS()) {
      await storage.remove(SESSION_KEY);
      return null;
    }
    return current;
  }

  async function requireSession() {
    const current = await session();
    if (!current) throw new ApiError(401, 'not_signed_in', 'Sign in first.');
    return current;
  }

  return {
    session,

    async sendCode(email, locale = 'fr') {
      await call('/v1/auth/code', { method: 'POST', body: { email, locale } });
    },

    async verifyCode(email, code) {
      const { data } = await call('/v1/auth/session', { method: 'POST', body: { email, code } });
      const current = toSession(data);
      await storage.set(SESSION_KEY, current);
      return current;
    },

    async verifyHandoffCode(email, code) {
      const { data } = await call('/v1/session-handoff/verify', { method: 'POST', body: { email, code } });
      const current = toSession(data);
      await storage.set(SESSION_KEY, current);
      return current;
    },

    async signOut() {
      const current = await storage.get(SESSION_KEY);
      await storage.remove(SESSION_KEY);
      if (current?.access_token) await call('/v1/auth/session', { method: 'DELETE', token: current.access_token });
    },

    async getWallet() {
      const current = await requireSession();
      const { data } = await call('/v1/me/wallet', { token: current.access_token });
      return data?.wallet_address ?? null;
    },

    async setWallet(address) {
      const current = await requireSession();
      const { data } = await call('/v1/me/wallet', {
        method: 'PATCH',
        token: current.access_token,
        body: { wallet_address: address },
      });
      if (!data || typeof data.wallet_address !== 'string') throw new ApiError(500, 'wallet_not_saved', 'Could not save the wallet.');
      return data.wallet_address;
    },

    async protect(order) {
      const current = await requireSession();
      const { data } = await call('/v1/policy-requests', {
        method: 'POST',
        token: current.access_token,
        body: {
          product_url: order.productUrl,
          order_ref: order.orderNo,
          purchase_price: order.priceMinor,
          currency: order.currency,
          purchased_at: order.orderedAt,
        },
      });
      return data;
    },

    async requestStatus(requestId) {
      const current = await requireSession();
      const { data } = await call(`/v1/policy-requests/${encodeURIComponent(requestId)}`, { token: current.access_token });
      return data;
    },

    async signInCode() {
      const current = await requireSession();
      try {
        const { data } = await call('/v1/session-handoff', { method: 'POST', token: current.access_token });
        return data;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) await storage.remove(SESSION_KEY);
        throw error;
      }
    },

    async recordShadow(purchase) {
      const current = await requireSession();
      const { data } = await call('/v1/shadow-purchases', {
        method: 'POST',
        token: current.access_token,
        body: purchase,
      });
      return data;
    },

    async recentRequests(limit = 5) {
      const current = await requireSession();
      const boundedLimit = Math.min(50, Math.max(1, Math.trunc(Number(limit) || 5)));
      const { data } = await call(`/v1/policy-requests?limit=${boundedLimit}`, { token: current.access_token });
      return data ?? [];
    },

    async recentClaims(limit = 10) {
      const current = await requireSession();
      const boundedLimit = Math.min(20, Math.max(1, Math.trunc(Number(limit) || 10)));
      const { data } = await call(`/v1/claims?limit=${boundedLimit}`, { token: current.access_token });
      return (data ?? []).map((claim) => ({
        id: claim.id,
        policyId: claim.policy_id,
        amountUsdc: Number(claim.amount_usdc),
        txSignature: claim.tx_signature,
        createdAt: claim.created_at,
        purchasePrice: claim.purchase_price ?? null,
        paidOnPrice: claim.paid_on_price == null ? null : Number(claim.paid_on_price),
        title: claim.title ?? null,
        productUrl: claim.url ?? null,
      }));
    },
  };
}
