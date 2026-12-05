// Extract a product's price from schema.org Product/Offer JSON-LD.
import { toUsdCents } from './price.js';

export type ExtractedPrice = {
  price: number; // USD cents
  currency: 'USD';
  inStock: boolean | null;
  seller: string | null;
  title: string | null;
};

type Json = Record<string, any>;

const LD_SCRIPT = /<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

export function extractJsonLd(html: string): ExtractedPrice | null {
  for (const block of ldBlocks(html)) {
    for (const node of flatten(block)) {
      // ProductGroup is accepted for stores that publish variant data.
      if (!isType(node, 'Product') && !isType(node, 'ProductGroup')) continue;
      const found = fromProduct(node);
      if (found) return found;
    }
  }
  return null;
}

function* ldBlocks(html: string): Generator<unknown> {
  for (const m of html.matchAll(LD_SCRIPT)) {
    const text = m[1].trim();
    try {
      yield JSON.parse(text);
    } catch {
      // Some pages put raw tabs/newlines inside JSON strings, which is invalid JSON.
      // Outside strings those characters are just whitespace, so replacing them with spaces is safe.
      try {
        yield JSON.parse(text.replace(/[\u0000-\u001F]/g, ' '));
      } catch {
        // Still malformed: skip it, other blocks may still work.
      }
    }
  }
}

// Keys that point at *other* products. A price found under them belongs to a variant or a
// recommendation rather than the product shown on this page.
const OTHER_PRODUCT_KEYS = new Set(['hasVariant', 'isVariantOf', 'isRelatedTo', 'isSimilarTo', 'isAccessoryOrSparePartFor', 'isConsumableFor', 'model']);

/** Every object in the block, depth-first, so nested Products are found too. */
function flatten(value: unknown, depth = 0): Json[] {
  if (depth > 8) return [];
  if (Array.isArray(value)) return value.flatMap((v) => flatten(v, depth + 1));
  if (value && typeof value === 'object') {
    const obj = value as Json;
    const children = Object.entries(obj).filter(([k]) => !OTHER_PRODUCT_KEYS.has(k)).map(([, v]) => v);
    return [obj, ...children.flatMap((v) => flatten(v, depth + 1))];
  }
  return [];
}

function isType(node: Json, type: string): boolean {
  return ([] as unknown[]).concat(node['@type'] ?? []).some((t) => t === type || t === `https://schema.org/${type}`);
}

function fromProduct(product: Json): ExtractedPrice | null {
  for (const offer of ([] as Json[]).concat(product.offers ?? [])) {
    if (!offer || typeof offer !== 'object') continue;
    const raw = isType(offer, 'AggregateOffer') ? offer.lowPrice ?? offer.price : offer.price ?? offer.priceSpecification?.price;
    const currency = String(offer.priceCurrency ?? offer.priceSpecification?.priceCurrency ?? '').toUpperCase();
    if (currency !== 'USD') continue;
    const price = toUsdCents(raw);
    if (price === null) continue;
    return {
      price,
      currency: 'USD',
      inStock: availability(offer.availability),
      seller: typeof offer.seller?.name === 'string' ? decodeEntities(offer.seller.name) : null,
      title: typeof product.name === 'string' ? decodeEntities(product.name) : null,
    };
  }
  return null;
}

function availability(value: unknown): boolean | null {
  if (typeof value !== 'string') return null;
  if (/(InStock|LimitedAvailability|OnlineOnly|InStoreOnly)$/i.test(value)) return true;
  if (/(OutOfStock|SoldOut|Discontinued|PreOrder|BackOrder)$/i.test(value)) return false;
  return null;
}

// Decode common named entities; &amp; must be decoded last.
const NAMED: Record<string, string> = {
  quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È',
  agrave: 'à', Agrave: 'À', ccedil: 'ç', Ccedil: 'Ç', rsquo: '’', lsquo: '‘', ndash: '–', mdash: '—', hellip: '…',
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);?/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([A-Za-z]+);/g, (m, name) => (name in NAMED ? NAMED[name] : m))
    .replace(/&amp;/g, '&')
    .trim();
}
