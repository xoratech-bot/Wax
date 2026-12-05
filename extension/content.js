// Runs only on order confirmation pages of supported stores (see manifest "matches").
// Show a small Wax card; nothing is sent until the user clicks the button.
(function () {
  const order = globalThis.WaxOrder?.readOrder(document);
  const i18n = globalThis.WaxI18n; // lib/i18n.js
  if (!order || !i18n || document.getElementById('wax-root')) return;

  const POLL_MS = 5000;
  const POLL_FOR_MS = 2 * 60 * 1000;

  // Language: the choice saved in the popup, else the store page's language, else the browser's.
  let lang = i18n.pickLang(null, document.documentElement.lang, navigator.language);
  let t = i18n.STRINGS[lang];

  // What the card shows; render() turns it into text in the current language.
  // phase: idle | sending | pending | accepted | rejected | error
  const state = { phase: 'idle', reason: null, error: null, errorText: null };

  loadBrandFont();

  // ---- UI (shadow DOM so the store's CSS can't touch it) ----
  const host = document.createElement('div');
  host.id = 'wax-root';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      [hidden] { display: none !important; }
      .card {
        position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; width: min(360px, calc(100vw - 32px));
        background: radial-gradient(140% 120% at 0% 0%, #13305c 0%, #0b1f3a 60%); color: #fff;
        border-radius: 18px; padding: 18px; box-sizing: border-box;
        box-shadow: 0 18px 50px rgba(11, 31, 58, .45), 0 0 0 1px rgba(255, 255, 255, .06) inset;
        font: 14px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing: antialiased;
        animation: in .35s cubic-bezier(.2, .9, .3, 1.2) both;
      }
      @keyframes in { from { opacity: 0; transform: translateY(16px) scale(.98); } }
      @media (prefers-reduced-motion: reduce) { .card { animation: none; } .dot.active { animation: none !important; } }
      .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
      .wordmark { font-family: 'Wax Outfit', system-ui, sans-serif; font-weight: 700; font-size: 20px; letter-spacing: -0.03em; line-height: 1; }
      .drop-i { position: relative; display: inline-block; letter-spacing: 0; margin-right: -0.03em; }
      .drop-i::after { content: ''; position: absolute; left: 50%; top: .13em; transform: translateX(-50%);
        border-left: .085em solid transparent; border-right: .085em solid transparent; border-top: .13em solid #f5c518; }
      .close { all: unset; cursor: pointer; color: #9fb0d0; font-size: 20px; line-height: 1; padding: 2px 6px; border-radius: 8px; }
      .close:hover { color: #fff; background: rgba(255, 255, 255, .1); }
      h2 { margin: 0 0 4px; font-family: 'Wax Outfit', system-ui, sans-serif; font-weight: 700; font-size: 21px; letter-spacing: -0.02em; }
      p { margin: 0 0 14px; color: #c3cee0; }
      .facts { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; margin-bottom: 14px; border-radius: 12px; overflow: hidden; background: rgba(255, 255, 255, .12); }
      .facts div { background: #0f2649; padding: 9px 12px; display: grid; }
      .facts span { font-size: 11px; color: #9fb0d0; text-transform: uppercase; letter-spacing: .05em; }
      .facts strong { font-size: 16px; }
      .btn { all: unset; box-sizing: border-box; display: block; width: 100%; text-align: center; cursor: pointer;
        background: #f5c518; color: #0b1f3a; font-weight: 800; font-size: 15px; border-radius: 12px; padding: 12px; transition: background .15s, transform .1s; }
      .btn:hover:not([disabled]) { background: #ffd84a; }
      .btn:active:not([disabled]) { transform: scale(.99); }
      .btn[disabled] { cursor: default; }
      .btn.done { background: #4ade80; color: #06301a; }
      .btn.failed { background: rgba(255, 255, 255, .12); color: #ffb4a8; }
      .track { list-style: none; margin: 14px 0 0; padding: 0; display: flex; align-items: flex-start; }
      .track li { flex: 1; display: grid; justify-items: center; gap: 6px; font-size: 11px; color: #9fb0d0; text-align: center; position: relative; }
      .track li + li::before { content: ''; position: absolute; top: 6px; right: 50%; width: 100%; height: 2px; background: rgba(255, 255, 255, .15); }
      .track li.done + li::before, .track li.done + li.done::before { background: #f5c518; }
      .dot { width: 14px; height: 14px; border-radius: 50%; background: #1d3a66; box-shadow: 0 0 0 3px #0b1f3a; position: relative; z-index: 1; }
      .done .dot { background: #f5c518; }
      .done { color: #fff; }
      .dot.active { background: #f5c518; animation: pulse 1.2s ease-in-out infinite; }
      @keyframes pulse { 50% { box-shadow: 0 0 0 3px #0b1f3a, 0 0 0 7px rgba(245, 197, 24, .35); } }
      .track.ok li .dot { background: #4ade80; }
      .track.ok li + li::before { background: #4ade80; }
      .track.bad li:last-child .dot { background: #f87171; }
      .status { margin-top: 12px; font-size: 13px; color: #dbe3f3; }
      .status:empty { display: none; }
      .ok { color: #7ee2a8; font-weight: 600; }
      .err { color: #ffb4a8; }
      .small { font-size: 11.5px; color: #8496b8; margin-top: 12px; }
    </style>
    <div class="card" role="dialog">
      <div class="head">
        <span class="wordmark" role="img" aria-label="Wax" translate="no"><span aria-hidden="true">Wax</span></span>
        <button class="close">×</button>
      </div>
      <h2 data-t="cardTitle"></h2>
      <p data-t="cardBody"></p>
      <div class="facts">
        <div><span data-t="cardPaid"></span><strong class="price"></strong></div>
        <div><span data-t="cardWindow"></span><strong data-t="cardDays"></strong></div>
      </div>
      <button class="btn"></button>
      <ol class="track" hidden><li><span class="dot"></span><span></span></li><li><span class="dot"></span><span></span></li><li><span class="dot"></span><span></span></li></ol>
      <div class="status" role="status" aria-live="polite"></div>
      <div class="small" data-t="privacy"></div>
    </div>`;
  const $ = (sel) => root.querySelector(sel);
  const btn = $('.btn');
  $('.close').addEventListener('click', () => host.remove());
  document.documentElement.appendChild(host);

  function render() {
    $('.card').setAttribute('aria-label', t.cardTitle);
    $('.close').setAttribute('aria-label', t.close);
    for (const el of root.querySelectorAll('[data-t]')) el.textContent = t[el.dataset.t];
    $('.price').textContent = i18n.formatMoney(order.priceMinor, order.currency, lang);

    const p = state.phase;
    btn.disabled = p !== 'idle' && p !== 'error';
    btn.className = 'btn' + (p === 'accepted' ? ' done' : p === 'rejected' ? ' failed' : '');
    btn.textContent = { sending: t.sending, pending: t.checking, accepted: t.protectedBtn, rejected: t.notProtected }[p] ?? t.protect;

    // Progress: sent → price check → protected.
    const track = $('.track');
    track.hidden = p === 'idle' || p === 'error';
    track.className = 'track' + (p === 'accepted' ? ' ok' : p === 'rejected' ? ' bad' : '');
    const steps = [...track.children];
    const reached = { sending: 0, pending: 1, accepted: 3, rejected: 2 }[p] ?? 0;
    steps.forEach((li, i) => {
      li.lastChild.textContent = p === 'rejected' && i === 2 ? t.notProtected : t.track[i];
      li.className = i < reached || (p === 'rejected' && i === 2) ? 'done' : '';
      li.firstChild.className = 'dot' + (i === reached && (p === 'sending' || p === 'pending') ? ' active' : '');
    });

    const [text, cls] =
      p === 'pending' ? [t.pendingMsg, '']
      : p === 'accepted' ? [t.acceptedMsg, 'ok']
      : p === 'rejected' ? [t.reasons[state.reason] ?? t.rejectedMsg, 'err']
      : p === 'error' ? [state.errorText ?? (state.error === 'not_found' ? t.notFound : t.protectErrors[state.error]) ?? t.retry, 'err']
      : ['', ''];
    $('.status').className = 'status ' + cls;
    $('.status').textContent = text;
  }

  function setLang(l) {
    lang = l;
    t = i18n.STRINGS[l];
    render();
  }

  // The popup's FR/EN switch also applies here while the card is open.
  try {
    chrome.storage.local.get(i18n.KEY).then((v) => v[i18n.KEY] && setLang(i18n.pickLang(v[i18n.KEY])));
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[i18n.KEY]) setLang(i18n.pickLang(changes[i18n.KEY].newValue, lang));
    });
  } catch {
    // extension reloaded: keep the page's language
  }
  render();

  function set(phase, extra = {}) {
    Object.assign(state, { phase, reason: null, error: null, errorText: null }, extra);
    render();
  }

  const send = (msg) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => resolve(res ?? { ok: false, error: 'no_response' }));
      } catch {
        resolve({ ok: false, error: 'extension_reloaded' });
      }
    });

  function showRequest(r) {
    if (!r) return set('error', { error: 'not_found' });
    if (r.status === 'accepted') return set('accepted');
    if (r.status === 'rejected') return set('rejected', { reason: r.reason });
    set('pending');
  }

  async function poll(requestId) {
    const until = Date.now() + POLL_FOR_MS;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const res = await send({ type: 'requestStatus', requestId });
      if (!res.ok) continue;
      showRequest(res.data);
      if (res.data && res.data.status !== 'pending') return;
    }
  }

  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    set('sending');
    const res = await send({ type: 'protect', order });

    if (res.ok) {
      showRequest({ status: res.data.status });
      return poll(res.data.request_id);
    }
    if (res.error === 'already_requested' && res.body?.request_id) {
      showRequest({ status: res.body.status });
      return poll(res.body.request_id);
    }
    set('error', { error: res.error, errorText: res.error === 'bad_input' ? res.body?.message : null });
  });

  /** The bold brand font for the wordmark and title (fonts/, listed in web_accessible_resources). */
  function loadBrandFont() {
    try {
      const faces = [
        ['outfit-latin.woff2', 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'],
        ['outfit-latin-ext.woff2', 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF'],
      ];
      for (const [file, unicodeRange] of faces) {
        const face = new FontFace('Wax Outfit', `url(${chrome.runtime.getURL('fonts/' + file)})`, { weight: '700', unicodeRange });
        document.fonts.add(face);
        face.load().catch(() => {});
      }
    } catch {
      // falls back to the system font
    }
  }
})();
