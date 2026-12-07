// Run: cd extension && node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createApi, ApiError } from '../lib/api.js';
import { isSolanaAddress } from '../lib/wallet.js';
import { formatUsdc, newPayouts, payoutMessage, productLabel } from '../lib/payouts.js';
import { answerHandoff } from '../lib/handoff.js';
import { readProduct, shadowStoreFor, toUsdCents } from '../lib/product.js';

// ---- wallet ------------------------------------------------------------------------------------

test('isSolanaAddress / Vérification d’une adresse Solana', () => {
  assert.equal(isSolanaAddress('41bWnXuUpGY6vYEhD9fq4eY1TrpdgUVpLMcDW5CZm9eS'), true); // agent key
  assert.equal(isSolanaAddress('11111111111111111111111111111111'), true); // system program (32 zero bytes)
  assert.equal(isSolanaAddress('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'), true);
  assert.equal(isSolanaAddress('0x71C7656EC7ab88b098defB751B7401B5f6d8976F'), false); // Ethereum
  assert.equal(isSolanaAddress('41bWnXuUpGY6vYEhD9fq4eY1TrpdgUVpLMcDW5CZm9eSaaa'), false); // too long
  assert.equal(isSolanaAddress('41bWnXuUpGY6vYEhD9fq4eY1TrpdgUVp'), false); // too short
  assert.equal(isSolanaAddress('41bWnXuUpGY6vYEhD9fq4eY1TrpdgUVpLMcDW5CZm9e0'), false); // "0" isn't base58
  assert.equal(isSolanaAddress(''), false);
  assert.equal(isSolanaAddress(null), false);
});

// ---- order page --------------------------------------------------------------------------------

const { readOrder, minorFromSchemaPrice } = (() => {
  const ctx = {};
  vm.runInNewContext(readFileSync(new URL('../lib/order.js', import.meta.url), 'utf8'), { globalThis: ctx });
  return ctx.WaxOrder;
})();

const ORDER = {
  orderNo: 'DM-0518467954',
  productUrl: 'https://demo.wax.pages.dev/products/everyday-backpack',
  priceMinor: 2400,
  currency: 'USD',
  orderedAt: '2026-11-17T09:51:29.852Z',
};

function fakeDoc({ dataset = null, ldJson = [] } = {}) {
  return {
    querySelector: (sel) => (sel === '[data-wax-order]' && dataset ? { dataset } : null),
    querySelectorAll: (sel) => (sel === 'script[type="application/ld+json"]' ? ldJson.map((t) => ({ textContent: t })) : []),
  };
}

const attrs = {
  waxOrder: ORDER.orderNo,
  waxProductUrl: ORDER.productUrl,
  waxPriceUsdCents: '2400',
  waxCurrency: 'USD',
  waxOrderedAt: ORDER.orderedAt,
};

const orderLd = JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Order',
  orderNumber: ORDER.orderNo,
  orderDate: ORDER.orderedAt,
  acceptedOffer: { '@type': 'Offer', price: '24.00', priceCurrency: 'USD', itemOffered: { '@type': 'Product', url: ORDER.productUrl } },
});

test('readOrder: demo-store data attributes / données de la boutique démo', () => {
  assert.deepEqual({ ...readOrder(fakeDoc({ dataset: attrs })) }, ORDER);
});

test('readOrder: falls back to schema.org Order JSON-LD / utilise le JSON-LD schema.org en secours', () => {
  assert.deepEqual({ ...readOrder(fakeDoc({ ldJson: ['{broken', orderLd] })) }, ORDER);
});

test('readOrder: not an order page or unusable data / page sans commande ou données invalides', () => {
  assert.equal(readOrder(fakeDoc()), null);
  assert.equal(readOrder(fakeDoc({ ldJson: [JSON.stringify({ '@type': 'Product', name: 'x' })] })), null);
  assert.equal(readOrder(fakeDoc({ dataset: { ...attrs, waxPriceUsdCents: '2400.5' } })), null);
  assert.equal(readOrder(fakeDoc({ dataset: { ...attrs, waxCurrency: 'ABC' } })), null);
  assert.equal(readOrder(fakeDoc({ dataset: { ...attrs, waxProductUrl: 'javascript:alert(1)' } })), null);
  assert.equal(readOrder(fakeDoc({ dataset: { ...attrs, waxOrder: 'DM 1 <b>' } })), null);
});

test('minorFromSchemaPrice accepts only USD and uses integer cents', () => {
  assert.equal(minorFromSchemaPrice('24.00', 'USD'), 2400);
  assert.equal(minorFromSchemaPrice('0.1', 'USD'), 10);
  assert.ok(Number.isNaN(minorFromSchemaPrice('24.00', 'EUR')));
  assert.ok(Number.isNaN(minorFromSchemaPrice('1.299,00', 'USD')));
});

test('demo product reader accepts USD JSON-LD only', () => {
  const page = {
    url: ORDER.productUrl,
    title: 'Everyday Backpack',
    ld: [JSON.stringify({
      '@type': 'Product',
      name: 'Everyday Backpack',
      offers: { '@type': 'Offer', price: '24.00', priceCurrency: 'USD' },
    })],
  };
  assert.deepEqual(readProduct(page), {
    ok: true,
    purchase: {
      store: 'demo',
      product_url: ORDER.productUrl,
      title: 'Everyday Backpack',
      page_price: 2400,
      currency: 'USD',
      category: null,
      seller: null,
    },
  });
  assert.equal(readProduct({ ...page, url: 'https://shop.example/products/item' }).error, 'not_supported');
  assert.equal(readProduct({ ...page, ld: [JSON.stringify({
    '@type': 'Product',
    offers: { price: '24.00', priceCurrency: 'EUR' },
  })] }).error, 'no_product');
  assert.equal(shadowStoreFor('https://demo.wax.pages.dev/about'), null);
});

test('manual USD input parses French and English decimal notation into cents', () => {
  assert.equal(toUsdCents('24,99'), 2499);
  assert.equal(toUsdCents('24.99'), 2499);
  assert.equal(toUsdCents('1,234.56'), 123456);
  assert.equal(toUsdCents('1 234,56'), 123456);
  assert.equal(toUsdCents('24.999'), null);
});

// ---- API client against a fake Wax API -----------------------------------------------------------

const URL_ = 'http://127.0.0.1:8787';
const T0 = Date.parse('2026-11-17T12:00:00Z');

function fakeBackend() {
  const calls = [];
  const state = { wallet: null, nextAccess: 1, sessionRevoked: false };
  const reply = (status, body) => new Response(status === 204 ? null : body === undefined ? '' : JSON.stringify(body), { status });
  const session = () => ({ access_token: `access-${state.nextAccess++}`, expires_at: new Date(T0 + 30 * 86400000).toISOString(), user: { id: 'user-a', email: 'a@example.com' } });

  const fetch = async (input, init = {}) => {
    const u = new URL(String(input));
    const path = u.pathname + u.search;
    const headers = new Headers(init.headers);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method ?? 'GET', path, auth: headers.get('authorization'), body });

    if (path === '/v1/auth/code') return reply(202, { status: 'sent' });
    if (path === '/v1/auth/session' && init.method === 'POST') return body.code === '12345678' ? reply(200, session()) : reply(401, { error: 'invalid_or_expired_code' });
    if (path === '/v1/auth/session' && init.method === 'DELETE') return reply(204);
    if (path === '/v1/me') return state.sessionRevoked ? reply(401, { error: 'not_signed_in' }) : reply(200, { id: 'user-a', email: 'a@example.com' });
    if (path === '/v1/me/wallet' && (init.method ?? 'GET') === 'GET') return reply(200, { wallet_address: state.wallet });
    if (path === '/v1/me/wallet' && init.method === 'PATCH') {
      state.wallet = body.wallet_address;
      return reply(200, { wallet_address: state.wallet });
    }
    if (path === '/v1/policy-requests' && init.method === 'POST') {
      if (!state.wallet) return reply(428, { error: 'wallet_missing', message: 'Add your Solana wallet address first.' });
      return reply(202, { request_id: 'req-1', status: 'pending' });
    }
    if (path === '/v1/policy-requests/req-1') return reply(200, { id: 'req-1', status: 'pending', reason: null });
    if (u.pathname === '/v1/policy-requests') return reply(200, [{ id: 'req-1', status: 'pending', reason: null }]);
    if (path === '/v1/session-handoff' && state.sessionRevoked) return reply(401, { error: 'not_signed_in', message: 'Your session expired. Sign in again.' });
    if (path === '/v1/session-handoff') return reply(200, { email: 'a@example.com', code: '87654321' });
    if (path === '/v1/session-handoff/verify') return body.code === '12345678' ? reply(200, session()) : reply(401, { error: 'invalid_or_expired_code' });
    if (u.pathname === '/v1/claims') {
      return reply(200, [{
        id: 1,
        policy_id: 'pol-1',
        amount_usdc: 1854166,
        tx_signature: 'sig-1',
        created_at: '2026-11-21T11:04:48Z',
        purchase_price: 129900,
        paid_on_price: 122000,
        title: 'Everyday Backpack',
        url: 'https://demo.wax.pages.dev/products/everyday-backpack',
      }]);
    }
    if (path === '/v1/shadow-purchases' && init.method === 'POST') return reply(201, { id: 7, ...body });
    throw new Error('unexpected ' + path);
  };
  return { calls, state, fetch };
}

function memoryStorage() {
  const m = new Map();
  return { m, get: async (k) => m.get(k), set: async (k, v) => void m.set(k, v), remove: async (k) => void m.delete(k) };
}

function setup() {
  const backend = fakeBackend();
  const storage = memoryStorage();
  let now = T0;
  const api = createApi({ url: URL_, fetch: backend.fetch, storage, now: () => now });
  return { api, backend, storage, advance: (s) => (now += s * 1000) };
}

test('email-code sign-in stores an API session / la connexion par e-mail enregistre la session API', async () => {
  const { api, backend } = setup();
  assert.equal(await api.session(), null);
  await api.sendCode('a@example.com');
  assert.deepEqual(backend.calls[0].body, { email: 'a@example.com', locale: 'fr' });
  await assert.rejects(api.verifyCode('a@example.com', '000000'), (e) => e instanceof ApiError && e.status === 401 && e.code === 'invalid_or_expired_code');
  const s = await api.verifyCode('a@example.com', '12345678');
  assert.equal(s.user.id, 'user-a');
  assert.equal((await api.session()).access_token, s.access_token);
});

test('expired sessions are deleted locally / les sessions expirées sont supprimées localement', async () => {
  const { api, storage, advance } = setup();
  await api.verifyCode('a@example.com', '12345678');
  advance(30 * 86400 + 1);
  assert.equal(await api.session(), null, 'signed out after the API-issued expiry');
  assert.equal(storage.m.size, 0);
});

test('wallet read/write uses the user token / le portefeuille utilise le jeton utilisateur', async () => {
  const { api, backend } = setup();
  await assert.rejects(api.getWallet(), (e) => e.code === 'not_signed_in');
  await api.verifyCode('a@example.com', '12345678');
  assert.equal(await api.getWallet(), null);
  assert.equal(await api.setWallet('41bWnXuUpGY6vYEhD9fq4eY1TrpdgUVpLMcDW5CZm9eS'), '41bWnXuUpGY6vYEhD9fq4eY1TrpdgUVpLMcDW5CZm9eS');
  const patch = backend.calls.find((c) => c.method === 'PATCH');
  assert.equal(patch.path, '/v1/me/wallet');
  assert.equal(patch.auth, 'Bearer access-1');
});

test('protect: wallet_missing (428), then 202 / protection : portefeuille manquant puis demande acceptée', async () => {
  const { api, backend } = setup();
  await api.verifyCode('a@example.com', '12345678');
  await assert.rejects(api.protect(ORDER), (e) => e.status === 428 && e.code === 'wallet_missing');
  await api.setWallet('41bWnXuUpGY6vYEhD9fq4eY1TrpdgUVpLMcDW5CZm9eS');
  assert.deepEqual(await api.protect(ORDER), { request_id: 'req-1', status: 'pending' });
  const call = backend.calls.findLast((c) => c.path === '/v1/policy-requests');
  assert.deepEqual(call.body, {
    product_url: ORDER.productUrl,
    order_ref: ORDER.orderNo,
    purchase_price: 2400,
    currency: 'USD',
    purchased_at: ORDER.orderedAt,
  });
  assert.equal(call.auth, 'Bearer access-1');
});

test('request status and sign-out / statut de la demande et déconnexion', async () => {
  const { api, storage, backend } = setup();
  await api.verifyCode('a@example.com', '12345678');
  assert.equal((await api.requestStatus('req-1')).status, 'pending');
  await api.signOut();
  assert.equal(storage.m.size, 0);
  // Only this session ends, so the dashboard stays signed in (INTERFACES §7).
  assert.ok(backend.calls.some((c) => c.method === 'DELETE' && c.path === '/v1/auth/session'));
  await assert.rejects(api.recentRequests(), (e) => e.code === 'not_signed_in');
});

test('recordShadow uses the user token / l’achat déclaré utilise le jeton utilisateur', async () => {
  const { api, backend } = setup();
  const purchase = { store: 'demo', product_url: ORDER.productUrl, title: 'Everyday Backpack', paid_price: 2400, page_price: 2400, currency: 'USD', category: 'Accessories', seller: 'Wax Demo Shop', purchased_on: '2026-11-20' };
  await assert.rejects(api.recordShadow(purchase), (e) => e.code === 'not_signed_in');
  await api.verifyCode('a@example.com', '12345678');
  assert.equal((await api.recordShadow(purchase)).id, 7);
  const call = backend.calls.findLast((c) => c.method === 'POST' && c.path === '/v1/shadow-purchases');
  assert.deepEqual(call.body, purchase);
  assert.equal(call.auth, 'Bearer access-1');
});

// ---- i18n --------------------------------------------------------------------------------------

const i18n = (() => {
  const ctx = {};
  vm.runInNewContext(readFileSync(new URL('../lib/i18n.js', import.meta.url), 'utf8'), ctx);
  return ctx.WaxI18n;
})();

test('i18n: French and English have the same keys, all filled', () => {
  const shape = (o) =>
    Object.entries(o)
      .map(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? `${k}{${shape(v)}}` : Array.isArray(v) ? `${k}[${v.length}]` : k))
      .sort()
      .join(',');
  assert.equal(shape(i18n.STRINGS.fr), shape(i18n.STRINGS.en));
  for (const lang of i18n.LANGS) {
    for (const [k, v] of Object.entries(i18n.STRINGS[lang])) assert.ok(v !== '' && v != null, `${lang}.${k}`);
  }
});

test('i18n: saved choice first, then page or browser language, else French', () => {
  assert.equal(i18n.pickLang('en', 'fr'), 'en');
  assert.equal(i18n.pickLang(undefined, 'en-US'), 'en');
  assert.equal(i18n.pickLang(null, 'de-DE', 'en-GB'), 'en');
  assert.equal(i18n.pickLang('de', 'fr'), 'fr');
  assert.equal(i18n.pickLang(undefined), 'fr');
});

test('i18n: USD cents format in French and English', () => {
  assert.equal(i18n.formatUsdCents(8900, 'fr'), '89,00\u00a0$');
  assert.equal(i18n.formatUsdCents(8900, 'en'), '$89.00');
  assert.equal(i18n.formatMoney(2400, 'USD', 'en'), '$24.00');
  assert.throws(() => i18n.formatMoney(2400, 'EUR', 'en'), /Unsupported currency/);
});

// ---- payouts -----------------------------------------------------------------------------------

test('recentClaims returns confirmed claims and payout prices / versements confirmés et prix appliqué', async () => {
  const { api, backend } = setup();
  await api.verifyCode('a@example.com', '12345678');
  const [c] = await api.recentClaims();
  assert.deepEqual(c, {
    id: 1,
    policyId: 'pol-1',
    amountUsdc: 1854166,
    txSignature: 'sig-1',
    createdAt: '2026-11-21T11:04:48Z',
    purchasePrice: 129900,
    paidOnPrice: 122000, // the higher of the two attested prices
    title: 'Everyday Backpack',
    productUrl: 'https://demo.wax.pages.dev/products/everyday-backpack',
  });
  const call = backend.calls.findLast((x) => x.path.startsWith('/v1/claims?limit='));
  assert.equal(call.auth, 'Bearer access-1');
});

test('newPayouts remembers old claims and reports new ones once / mémorise et signale chaque nouveau versement une fois', () => {
  const first = newPayouts([{ id: 1 }], undefined, 'user-a');
  assert.deepEqual(first, { fresh: [], seen: { user: 'user-a', ids: [1] } }, 'no replay of old payouts');
  const second = newPayouts([{ id: 2 }, { id: 1 }], first.seen, 'user-a');
  assert.deepEqual(second.fresh, [{ id: 2 }]);
  assert.deepEqual(newPayouts([{ id: 2 }, { id: 1 }], second.seen, 'user-a').fresh, [], 'not twice');
  assert.deepEqual(newPayouts([{ id: 3 }], second.seen, 'user-b').fresh, [], 'another user starts fresh');
});

test('payout notification text in French and English', () => {
  const claim = { amountUsdc: 1854166, purchasePrice: 129900, paidOnPrice: 121000, title: 'Everyday Backpack', productUrl: null };
  assert.deepEqual(payoutMessage(claim, i18n.STRINGS.fr, 'fr', i18n.formatUsdCents), {
    title: '💸 1,85 USDC versés',
    message: 'Le prix de Everyday Backpack a baissé de 89,00\u00a0$. La différence a été envoyée à ton portefeuille.',
  });
  assert.deepEqual(payoutMessage(claim, i18n.STRINGS.en, 'en', i18n.formatUsdCents), {
    title: "💸 You've been paid 1.85 USDC",
    message: 'The price of Everyday Backpack dropped $89.00. We sent the difference to your wallet.',
  });
  const unknown = payoutMessage({ ...claim, paidOnPrice: null }, i18n.STRINGS.en, 'en', i18n.formatUsdCents);
  assert.equal(unknown.message, 'The price of Everyday Backpack dropped. We sent the difference to your wallet.');
});

test('formatUsdc rounds down; productLabel falls back to the URL / arrondi USDC et nom produit de secours', () => {
  assert.equal(formatUsdc(1859999, 'en'), '1.85');
  assert.equal(formatUsdc(5000000, 'fr'), '5,00');
  assert.equal(productLabel({ title: null, productUrl: 'https://demo.wax.pages.dev/products/everyday-backpack' }), 'everyday backpack');
});

// ---- sign-in handoff (§7) ---------------------------------------------------------------------------

const SITE = 'https://wax.pages.dev';

test('signInCode requests a handoff code / demande un code de transfert avec le jeton utilisateur', async () => {
  const { api, backend } = setup();
  await api.verifyCode('a@example.com', '12345678');
  assert.deepEqual(await api.signInCode(), { email: 'a@example.com', code: '87654321' });
  const call = backend.calls.findLast((c) => c.path === '/v1/session-handoff');
  assert.equal(call.method, 'POST');
  assert.equal(call.auth, 'Bearer access-1');
});

test('handoff only allows our site / le transfert est réservé à notre site', async () => {
  const { api } = setup();
  for (const origin of ['https://evil.example', 'https://wax.pages.dev.evil.example', undefined]) {
    assert.deepEqual(await answerHandoff({ type: 'wax/status' }, origin, api), { error: 'forbidden' });
  }
  assert.deepEqual(await answerHandoff({ type: 'wax/status' }, SITE, api), { signedIn: false, email: null });
});

test('handoff reports status and issues a dashboard code / statut et code pour le tableau de bord', async () => {
  const { api } = setup();
  assert.deepEqual(await answerHandoff({ type: 'wax/sign-in-code' }, SITE, api), { error: 'not_signed_in' });
  await api.verifyCode('a@example.com', '12345678');
  assert.deepEqual(await answerHandoff({ type: 'wax/status' }, SITE, api), { signedIn: true, email: 'a@example.com' });
  assert.deepEqual(await answerHandoff({ type: 'wax/sign-in-code' }, SITE, api), { email: 'a@example.com', code: '87654321' });
});

test('handoff drops revoked sessions / le transfert supprime les sessions révoquées', async () => {
  const { api, backend } = setup();
  await api.verifyCode('a@example.com', '12345678');
  backend.state.sessionRevoked = true; // e.g. a global sign-out on another side
  assert.deepEqual(await answerHandoff({ type: 'wax/sign-in-code' }, SITE, api), { error: 'not_signed_in' });
  assert.deepEqual(await answerHandoff({ type: 'wax/status' }, SITE, api), { signedIn: false, email: null });
});

test('handoff signs in only a signed-out extension / connexion sans remplacer un compte déjà ouvert', async () => {
  const { api } = setup();
  assert.deepEqual(await answerHandoff({ type: 'wax/sign-in', email: 'a@example.com', code: 'abc' }, SITE, api), { ok: false, error: 'bad_input' });
  assert.deepEqual(await answerHandoff({ type: 'wax/sign-in', email: 'a@example.com', code: '00000000' }, SITE, api), { error: 'invalid_or_expired_code' }, 'wrong code');
  assert.deepEqual(await answerHandoff({ type: 'wax/sign-in', email: 'a@example.com', code: '12345678' }, SITE, api), { ok: true });
  assert.equal((await api.session()).user.email, 'a@example.com');
  assert.deepEqual(await answerHandoff({ type: 'wax/sign-in', email: 'b@example.com', code: '12345678' }, SITE, api), { ok: false, error: 'already_signed_in' });
  assert.deepEqual(await answerHandoff({ type: 'nope' }, SITE, api), { error: 'unknown_message' });
});