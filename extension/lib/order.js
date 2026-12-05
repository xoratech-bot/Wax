// Reads a purchase from an order confirmation page. Classic script (content scripts can't be
// ES modules): it defines globalThis.WaxOrder, used by content.js and the tests.
//
// Sources, in order: the data-wax-* attributes the demo store renders, then schema.org Order
// JSON-LD. Prices are integer USD cents; no unrelated personal data is read.
(function () {
  const CURRENCY_DECIMALS = { USD: 2 };

  function fromAttributes(doc) {
    const el = doc.querySelector('[data-wax-order]');
    if (!el) return null;
    const d = el.dataset;
    const priceUsdCents = d.waxPriceUsdCents;
    const currency = d.waxCurrency || 'USD';
    return {
      orderNo: d.waxOrder,
      productUrl: d.waxProductUrl,
      priceMinor: Number(priceUsdCents),
      currency: currency.toUpperCase(),
      orderedAt: d.waxOrderedAt,
    };
  }

  function minorFromSchemaPrice(price, currency = 'USD') {
    currency = typeof currency === 'string' ? currency.toUpperCase() : '';
    const decimals = CURRENCY_DECIMALS[currency];
    if (decimals === undefined) return NaN;
    const m = String(price).match(/^(\d+)(?:\.(\d+))?$/);
    if (!m || (m[2]?.length ?? 0) > decimals && /[1-9]/.test(m[2].slice(decimals))) return NaN;
    const factor = 10 ** decimals;
    const fraction = decimals ? Number((m[2] || '').slice(0, decimals).padEnd(decimals, '0') || '0') : 0;
    const minor = Number(m[1]) * factor + fraction;
    return Number.isSafeInteger(minor) ? minor : NaN;
  }

  function fromJsonLd(doc) {
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      try {
        data = JSON.parse(script.textContent);
      } catch {
        continue;
      }
      for (const node of [].concat(data['@graph'] || data)) {
        if (node?.['@type'] !== 'Order') continue;
        const offer = [].concat(node.acceptedOffer || [])[0];
        if (!offer) continue;
        const currency = typeof offer.priceCurrency === 'string' ? offer.priceCurrency.toUpperCase() : '';
        return {
          orderNo: node.orderNumber,
          productUrl: offer.itemOffered?.url,
          priceMinor: minorFromSchemaPrice(offer.price, currency),
          currency,
          orderedAt: node.orderDate,
        };
      }
    }
    return null;
  }

  function valid(o) {
    return (
      !!o &&
      typeof o.orderNo === 'string' && /^[A-Za-z0-9._-]{1,100}$/.test(o.orderNo) &&
      typeof o.productUrl === 'string' && /^https?:\/\//.test(o.productUrl) &&
      Number.isSafeInteger(o.priceMinor) && o.priceMinor > 0 &&
      Object.hasOwn(CURRENCY_DECIMALS, o.currency) &&
      typeof o.orderedAt === 'string' && !Number.isNaN(Date.parse(o.orderedAt))
    );
  }

  /** The purchase on this page, or null if it isn't a readable order confirmation. */
  function readOrder(doc) {
    for (const source of [fromAttributes, fromJsonLd]) {
      const o = source(doc);
      if (valid(o)) return o;
    }
    return null;
  }

  globalThis.WaxOrder = { readOrder, minorFromSchemaPrice };
})();
