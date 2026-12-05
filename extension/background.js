// Service worker. Holds the session and talks to the backend for the content script,
// so the page itself never sees tokens.
import { API_URL } from './config.js';
import { createApi, ApiError } from './lib/api.js';
import './lib/i18n.js'; // defines globalThis.WaxI18n
import { DASHBOARD_URL, SEEN_KEY, explorerTx, newPayouts, payoutMessage } from './lib/payouts.js';
import { answerHandoff } from './lib/handoff.js';

const storage = {
  get: async (k) => (await chrome.storage.local.get(k))[k],
  set: (k, v) => chrome.storage.local.set({ [k]: v }),
  remove: (k) => chrome.storage.local.remove(k),
};
const api = createApi({ url: API_URL, fetch: (...a) => fetch(...a), storage });

const handlers = {
  async state() {
    const s = await api.session();
    if (!s) return { signedIn: false };
    return { signedIn: true, email: s.user.email, wallet: await api.getWallet() };
  },
  async protect({ order }) {
    return api.protect(order);
  },
  async requestStatus({ requestId }) {
    return api.requestStatus(requestId);
  },
  async checkPayouts() {
    return checkPayouts();
  },
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own content scripts and pages may ask.
  if (sender.id !== chrome.runtime.id || !handlers[msg?.type]) return false;
  handlers[msg.type](msg)
    .then((data) => sendResponse({ ok: true, data }))
    .catch((e) =>
      sendResponse({
        ok: false,
        status: e instanceof ApiError ? e.status : 0,
        error: e instanceof ApiError ? e.code : 'network_error',
        body: e instanceof ApiError ? e.body : null,
      }),
    );
  return true; // async response
});

// ---- Payout notifications ------------------------------------------------------------------------
// Every 30 s while signed in, look for confirmed claims we haven't seen and show a notification.

const PAYOUT_ALARM = 'payouts';

async function ensureAlarm() {
  if (!(await chrome.alarms.get(PAYOUT_ALARM))) chrome.alarms.create(PAYOUT_ALARM, { periodInMinutes: 0.5, delayInMinutes: 0.1 });
}
chrome.runtime.onInstalled.addListener(ensureAlarm);
chrome.runtime.onStartup.addListener(ensureAlarm);
ensureAlarm();

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === PAYOUT_ALARM) checkPayouts().catch(() => {}); // offline or signed out: try again next time
});

let running = null;
function checkPayouts() {
  running ??= findNewPayouts().finally(() => (running = null)); // one check at a time
  return running;
}

async function findNewPayouts() {
  const s = await api.session();
  if (!s) {
    await storage.remove(SEEN_KEY);
    return 0;
  }
  const claims = await api.recentClaims();
  const { fresh, seen } = newPayouts(claims, await storage.get(SEEN_KEY), s.user.id);
  await storage.set(SEEN_KEY, seen);
  if (fresh.length === 0) return 0;

  const { STRINGS, KEY, pickLang, formatUsdCents } = globalThis.WaxI18n;
  const lang = pickLang(await storage.get(KEY), navigator.language);
  const t = STRINGS[lang];
  for (const c of fresh.slice(0, 3)) {
    const { title, message } = payoutMessage(c, t, lang, formatUsdCents);
    chrome.notifications.create(`payout:${c.txSignature ?? c.id}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/128.png'),
      title,
      message,
      contextMessage: 'Wax · devnet',
      buttons: c.txSignature ? [{ title: t.viewTx }] : [],
      priority: 2,
      requireInteraction: true, // stays until dismissed, so it isn't missed
    });
  }
  chrome.action.setBadgeBackgroundColor({ color: '#f5c518' });
  chrome.action.setBadgeTextColor?.({ color: '#0b1f3a' });
  chrome.action.setBadgeText({ text: '$' }); // cleared when the popup opens
  return fresh.length;
}

const payoutTx = (id) => (id.startsWith('payout:') && !/^payout:\d+$/.test(id) ? id.slice('payout:'.length) : null);

chrome.notifications.onClicked.addListener((id) => {
  if (!id.startsWith('payout:')) return;
  chrome.tabs.create({ url: DASHBOARD_URL });
  chrome.notifications.clear(id);
});

chrome.notifications.onButtonClicked.addListener((id) => {
  const sig = payoutTx(id);
  if (sig) chrome.tabs.create({ url: explorerTx(sig) });
  chrome.notifications.clear(id);
});

// ---- Sign in once with the dashboard (docs/INTERFACES.md §7) --------------------------------------
// wax.pages.dev may ask for our sign-in status, a one-time code for our account, or to sign us in
// with a code for its account. lib/handoff.js checks the origin and the rules.

chrome.runtime.onMessageExternal.addListener((msg, sender, sendResponse) => {
  answerHandoff(msg, sender.origin, api).then(sendResponse);
  return true; // async response
});
