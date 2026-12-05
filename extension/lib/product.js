const DEMO_HOST = 'demo.wax.pages.dev';

export function shadowStoreFor(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return ['https:', 'http:'].includes(url.protocol) &&
      url.hostname.toLowerCase() === DEMO_HOST &&
      /^\/products\/[^/]+\/?$/.test(url.pathname)
      ? 'demo'
      : null;
  } catch {
    return null;
  }
}

export function toUsdCents(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  let text = String(value).trim().replace(/^(?:USD\s*)?\$?\s*|\s*(?:USD)?$/gi, '');
  if (!text || !/^[\d.,\s\u00a0]+$/.test(text)) return null;
  text = text.replace(/[\s\u00a0]/g, '');

  const comma = text.lastIndexOf(',');
  const dot = text.lastIndexOf('.');
  let decimal = '';
  if (comma >= 0 && dot >= 0) {
    const separator = comma > dot ? ',' : '.';
    const grouping = separator === ',' ? /\./g : /,/g;
    decimal = text.slice(Math.max(comma, dot) + 1);
    text = text.slice(0, Math.max(comma, dot)).replace(grouping, '');
  } else if (comma >= 0 || dot >= 0) {
    const index = Math.max(comma, dot);
    const fraction = text.slice(index + 1);
    if (fraction.length <= 2) {
      decimal = fraction;
      text = text.slice(0, index);
    } else {
      return null;
    }
  }
  if (!/^\d+$/.test(text) || (decimal && !/^\d{1,2}$/.test(decimal))) return null;
  const cents = Number(text) * 100 + Number(decimal.padEnd(2, '0') || 0);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

export function readProduct(page) {
  if (!page || typeof page.url !== 'string' || !shadowStoreFor(page.url)) {
    return { ok: false, error: 'not_supported' };
  }
  const url = new URL(page.url).href;
  for (const raw of page.ld ?? []) {
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      continue;
    }
    for (const node of flatten(data)) {
      if (!hasType(node, 'Product')) continue;
      const offers = Array.isArray(node.offers) ? node.offers : [node.offers];
      for (const offer of offers) {
        if (!offer || typeof offer !== 'object') continue;
        if (String(offer.priceCurrency ?? '').toUpperCase() !== 'USD') continue;
        const price = toUsdCents(offer.price ?? offer.lowPrice);
        if (price === null) continue;
        return {
          ok: true,
          purchase: {
            store: 'demo',
            product_url: url,
            title: typeof node.name === 'string' ? node.name.slice(0, 300) : page.title?.slice(0, 300) ?? null,
            page_price: price,
            currency: 'USD',
            category: typeof node.category === 'string' ? node.category.slice(0, 500) : null,
            seller: typeof offer.seller?.name === 'string' ? offer.seller.name.slice(0, 200) : null,
          },
        };
      }
    }
  }
  return { ok: false, error: 'no_product' };
}

function flatten(value, depth = 0) {
  if (depth > 8) return [];
  if (Array.isArray(value)) return value.flatMap((item) => flatten(item, depth + 1));
  if (!value || typeof value !== 'object') return [];
  const children = Object.entries(value)
    .filter(([key]) => key !== 'isVariantOf' && key !== 'isRelatedTo')
    .flatMap(([, child]) => flatten(child, depth + 1));
  return [value, ...children];
}

function hasType(node, type) {
  return [].concat(node['@type'] ?? []).some((value) =>
    value === type || value === `https://schema.org/${type}`,
  );
}
