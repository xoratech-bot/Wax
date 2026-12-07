import { API_URL } from './config.js';
import { createApi, ApiError } from './lib/api.js';
import { isSolanaAddress } from './lib/wallet.js';
import { readProduct, shadowStoreFor, toUsdCents } from './lib/product.js';
import { DASHBOARD_URL, explorerTx, productLabel } from './lib/payouts.js';

const { KEY: LANG_KEY, STRINGS, pickLang, formatUsdCents } = globalThis.WaxI18n; // lib/i18n.js

const storage = {
  get: async (k) => (await chrome.storage.local.get(k))[k],
  set: (k, v) => chrome.storage.local.set({ [k]: v }),
  remove: (k) => chrome.storage.local.remove(k),
};
const api = createApi({ url: API_URL, fetch: (...a) => fetch(...a), storage });

const $ = (id) => document.getElementById(id);
const DEMO_STORE = 'https://demo.wax.pages.dev';
const POOL_URL = 'https://wax.pages.dev/pool';

let lang = 'fr';
let t = STRINGS.fr;
const money = (cents) => formatUsdCents(cents, lang);
// micro-USDC → dollars, rounded down to the cent so a refund is never overstated (1 USDC = $1).
const usdc = (micro) => formatUsdCents(Math.floor(micro / 1e4), lang);
// What the last load fetched, so switching language repaints without fetching again.
const state = { session: null, wallet: null, requests: [], claims: [], shadow: null };

// ---- Language ------------------------------------------------------------------------------------

const lookup = (path) => path.split('.').reduce((o, k) => o?.[k], t);

/** Fills every data-t* element from the current language. */
function translate() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = lookup(el.dataset.t);
  for (const el of document.querySelectorAll('[data-t-placeholder]')) el.placeholder = lookup(el.dataset.tPlaceholder);
  for (const el of document.querySelectorAll('[data-t-aria]')) el.setAttribute('aria-label', lookup(el.dataset.tAria));
  for (const el of document.querySelectorAll('[data-t-title]')) el.title = lookup(el.dataset.tTitle);
  for (const b of document.querySelectorAll('.lang-switch button')) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
  if ($('shadow-save').dataset.done === '1') $('shadow-save').textContent = t.shadowSaved;
  const email = $('code-form').dataset.email;
  if (email) $('sent-to').textContent = t.codeSentTo(email);
}

function setLang(l) {
  lang = l;
  t = STRINGS[l];
  translate();
  paint();
}

for (const b of document.querySelectorAll('.lang-switch button')) {
  b.addEventListener('click', () => {
    if (b.dataset.lang === lang) return;
    storage.set(LANG_KEY, b.dataset.lang); // shared with the order-page card
    say('');
    setLang(b.dataset.lang);
  });
}

// ---- Messages ------------------------------------------------------------------------------------

let sayTimer = null;
function say(text, cls = '') {
  $('msg').className = cls;
  $('msg').textContent = text;
  clearTimeout(sayTimer);
  // In the signed-in app the message floats above the tabs; confirmations fade after a few seconds.
  if (text && cls !== 'err' && state.session) sayTimer = setTimeout(() => say(''), 3500);
}

function errorText(e) {
  if (!(e instanceof ApiError)) return t.errNetwork;
  if (e.code === '23505') return t.errDuplicate;
  if (e.code === '42501') return t.errDenied;
  if (e.code === 'otp_expired' || e.code === 'invalid_or_expired_code' || e.status === 403) return t.errCode;
  if (e.status === 429 || e.code === 'over_email_send_rate_limit') return t.errRate;
  return e.message || t.errGeneric;
}

async function busy(button, fn) {
  button.disabled = true;
  try {
    await fn();
  } catch (e) {
    say(errorText(e), 'err');
  } finally {
    button.disabled = button.dataset.done === '1'; // stays disabled once its job is done
  }
}

// ---- Shadow mode (docs/INTERFACES.md §10) -------------------------------------------------------
// Read the active product page only after the user opens the popup; nothing is sent before consent.

async function readActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !shadowStoreFor(tab.url ?? '')) return null;
  const [res] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: () => ({
      url: location.href,
      title: document.title,
      ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent),
    }),
  });
  return res?.result ? readProduct(res.result) : null;
}

/** Reads the tab and fills the form once; paint() keeps the product line in the current language. */
async function loadShadow() {
  const read = await readActiveTab().catch(() => null);
  state.shadow = read;
  if (!read?.ok) return;
  const p = read.purchase;
  const plain = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  $('shadow-paid').value = p.page_price ? plain.format(p.page_price / 100) : '';
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  Object.assign($('shadow-date'), { value: today, max: today, min: monthAgo });
}

$('shadow-save').addEventListener('click', (ev) =>
  busy(ev.currentTarget, async () => {
    const paid = toUsdCents($('shadow-paid').value.trim());
    if (!Number.isSafeInteger(paid) || paid <= 0) return say(t.enterPaid, 'err');
    const read = await readActiveTab(); // read again: the tab may have changed since the popup opened
    if (!read?.ok) return say(t.shadowErrors[read?.error] ?? t.shadowUnreadable, 'err');
    await api.recordShadow({ ...read.purchase, paid_price: paid, purchased_on: $('shadow-date').value });
    $('shadow-save').dataset.done = '1';
    $('shadow-save').textContent = t.shadowSaved;
    say(t.shadowThanks, 'ok');
  }),
);

// ---- Signed-in view --------------------------------------------------------------------------------

async function load() {
  state.session = await api.session().catch(() => null);
  if (state.session) {
    const [wallet, requests, claims] = await Promise.all([
      api.getWallet().catch(() => null),
      api.recentRequests(20).catch(() => []),
      api.recentClaims().catch(() => []),
      loadShadow(),
    ]);
    state.wallet = wallet;
    state.requests = requests;
    state.claims = claims;
    $('wallet').value = wallet ?? '';
  }
  paint();
}

/** A readable name from a product URL: ".../aurora-anc-headphones" → "aurora anc headphones". */
function nameFromUrl(url) {
  const slug = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
  return slug.replace(/\.html?$/, '').replace(/-p-\d+$/, '').replace(/-/g, ' ');
}

const link = (href, text) => Object.assign(document.createElement('a'), { href, target: '_blank', rel: 'noopener', textContent: text });
const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? '' });
const shortAddress = (a) => `${a.slice(0, 4)}…${a.slice(-4)}`;

function emptyState(title, hint, linkText) {
  const li = el('li', 'empty');
  li.append(el('strong', '', title), el('span', 'hint', hint));
  if (linkText) li.append(link(DEMO_STORE, `${linkText} →`));
  return li;
}

/** Which tab is open: home (protections), payouts or settings. */
let view = 'home';
function show(v) {
  view = v;
  for (const name of ['home', 'payouts', 'settings']) $(`view-${name}`).hidden = name !== v;
  for (const b of document.querySelectorAll('.tabs button')) {
    if (b.dataset.view === v) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  document.querySelector('.views').scrollTop = 0;
}
for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => show(b.dataset.view));

function paint() {
  const s = state.session;
  $('signed-out').hidden = !!s;
  $('signed-in').hidden = !s;
  if (!s) return;
  const paidByPolicy = new Map(state.claims.map((c) => [c.policyId, c]));

  // Header: who, and the payout wallet (click to copy), like a wallet app's account row.
  $('who').textContent = s.user.email;
  $('avatar').textContent = (s.user.email ?? '?').slice(0, 1);
  $('wallet-short').className = `wallet-short${state.wallet ? '' : ' missing'}`;
  $('wallet-short-text').textContent = state.wallet ? shortAddress(state.wallet) : t.addWalletShort;
  $('wallet-short').title = state.wallet ?? t.addWallet;
  $('wallet-banner').hidden = !!state.wallet;

  // Home: total refunded, counts, quick links.
  const total = state.claims.reduce((sum, c) => sum + c.amountUsdc, 0);
  $('total-paid').textContent = usdc(total);
  const active = state.requests.filter((r) => r.status === 'accepted' && !paidByPolicy.has(r.policy_id)).length;
  const checking = state.requests.filter((r) => r.status === 'pending').length;
  $('balance-sub').textContent = t.balanceSub(active, checking);
  $('go-store').href = DEMO_STORE;
  $('go-dashboard').href = DASHBOARD_URL;
  $('go-pool').href = POOL_URL;

  const read = state.shadow;
  $('shadow').hidden = !read;
  if (read) {
    if (read.ok) {
      const p = read.purchase;
      $('shadow-product').textContent = `${p.title ?? t.product}${p.page_price ? ' · ' + money(p.page_price) : ''}`;
      $('shadow-save').disabled = $('shadow-save').dataset.done === '1';
    } else {
      $('shadow-product').textContent = t.shadowErrors[read.error] ?? t.shadowUnreadable;
      $('shadow-save').disabled = true;
    }
  }

  $('requests').replaceChildren(
    ...(state.requests.length === 0
      ? [emptyState(t.noRequests, t.noRequestsHint, t.openDemo)]
      : state.requests.map((r) => {
          const li = el('li', 'req');
          const paid = r.policy_id ? paidByPolicy.get(r.policy_id) : null;
          const pill = el('span', `pill ${paid ? 'paid' : r.status}`, paid ? `${t.status.paid} · ${usdc(paid.amountUsdc)}` : (t.status[r.status] ?? r.status));
          const meta = el('span', 'meta', `${money(r.claimed_price)} · ${new Date(r.created_at).toLocaleDateString(t.locale)}`);
          li.append(el('span', 'name', nameFromUrl(r.product_url)), pill, meta);
          return li;
        })),
  );

  // Payouts: what was paid, for which drop, with the transaction.
  $('payouts').replaceChildren(
    ...(state.claims.length === 0
      ? [emptyState(t.noPayouts, t.noPayoutsHint)]
      : state.claims.map((c) => {
          const li = el('li', 'payout');
          const drop = c.purchasePrice != null && c.paidOnPrice != null ? c.purchasePrice - c.paidOnPrice : null;
          const meta = el('span', 'meta', [drop > 0 ? t.dropped(money(drop)) : null, new Date(c.createdAt).toLocaleDateString(t.locale)].filter(Boolean).join(' · '));
          if (c.txSignature) meta.append(' · ', link(explorerTx(c.txSignature), t.viewTx));
          li.append(el('span', 'coin', '$'), el('span', 'name', productLabel(c) ?? t.product), el('span', 'amount', `+${usdc(c.amountUsdc)}`), meta);
          return li;
        })),
  );

  // Settings
  const chip = $('wallet-chip');
  chip.className = `chip ${state.wallet ? 'ok' : 'missing'}`;
  chip.textContent = state.wallet ? t.walletLinked : t.walletMissing;
  $('settings-email').textContent = s.user.email;
  $('version').textContent = chrome.runtime?.getManifest?.().version ?? '';
}

$('wallet-short').addEventListener('click', async () => {
  if (!state.wallet) return show('settings');
  await navigator.clipboard.writeText(state.wallet).catch(() => {});
  say(t.copied, 'ok');
});
$('wallet-banner').addEventListener('click', () => {
  show('settings');
  $('wallet').focus();
});

// ---- Sign-in, wallet, sign-out ---------------------------------------------------------------------

$('email-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const email = $('email').value.trim();
  busy(ev.submitter, async () => {
    await api.sendCode(email, lang);
    $('code-form').dataset.email = email;
    $('sent-to').textContent = t.codeSentTo(email);
    $('email-form').hidden = true;
    $('code-form').hidden = false;
    $('code').focus();
    say(t.codeSent, 'ok');
  });
});

$('code-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  busy(ev.submitter, async () => {
    await api.verifyCode($('code-form').dataset.email, $('code').value.replace(/\D/g, ''));
    say(t.signedIn, 'ok');
    await load();
  });
});

$('back').addEventListener('click', () => {
  $('code-form').hidden = true;
  $('email-form').hidden = false;
  delete $('code-form').dataset.email;
  say('');
});

$('wallet-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const address = $('wallet').value.trim();
  if (!isSolanaAddress(address)) return say(t.badWallet, 'err');
  busy(ev.submitter, async () => {
    await api.setWallet(address);
    state.wallet = address;
    paint();
    say(t.walletSaved, 'ok');
  });
});

$('sign-out').addEventListener('click', async () => {
  await api.signOut();
  state.session = null;
  show('home');
  say(t.signedOut);
  await load();
});

// ---- Start -------------------------------------------------------------------------------------------

chrome.action.setBadgeText({ text: '' }).catch(() => {}); // the "$" a new payout put on the icon
lang = pickLang(await storage.get(LANG_KEY).catch(() => null), navigator.language);
t = STRINGS[lang];
translate();
load();