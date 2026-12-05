import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJsonLd } from './jsonld.js';

const page = (data: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(data)}</script>`;

test('extracts a USD offer and decodes the product title', () => {
  const html = page({
    '@type': 'Product',
    name: 'Everyday &amp; Travel Backpack',
    offers: {
      '@type': 'Offer',
      price: '129.99',
      priceCurrency: 'USD',
      availability: 'https://schema.org/InStock',
      seller: { name: 'Wax Demo Shop' },
    },
  });
  assert.deepEqual(extractJsonLd(html), {
    price: 12999,
    currency: 'USD',
    inStock: true,
    seller: 'Wax Demo Shop',
    title: 'Everyday & Travel Backpack',
  });
});

test('finds products nested in graph data and uses AggregateOffer low price', () => {
  const html = page({
    '@graph': [
      { '@type': 'WebPage' },
      {
        '@type': ['Product'],
        name: 'Wireless Headphones',
        offers: {
          '@type': 'AggregateOffer',
          lowPrice: '2,150.00',
          priceCurrency: 'USD',
          availability: 'https://schema.org/OutOfStock',
        },
      },
    ],
  });
  assert.deepEqual(extractJsonLd(html), {
    price: 215000,
    currency: 'USD',
    inStock: false,
    seller: null,
    title: 'Wireless Headphones',
  });
});

test('ignores non-USD prices and prices for related products', () => {
  const html = page({
    '@type': 'Product',
    name: 'Main product',
    isRelatedTo: {
      '@type': 'Product',
      offers: { price: '10.00', priceCurrency: 'USD' },
    },
    offers: { price: '10.00', priceCurrency: 'EUR' },
  });
  assert.equal(extractJsonLd(html), null);
});

test('tolerates raw control characters and skips malformed blocks', () => {
  const html = `<script type="application/ld+json">{not json</script>
<script type="application/ld+json">
{"@type":"Product","name":"Travel Pack","description":"line one
line two","offers":{"price":"52.99","priceCurrency":"USD"}}
</script>`;
  assert.equal(extractJsonLd(html)?.price, 5299);
});

test('decodes numeric HTML entities in product titles', () => {
  const html = page({
    '@type': 'Product',
    name: 'Canvas &#38; Travel Pack',
    offers: { price: 99.9, priceCurrency: 'USD' },
  });
  assert.equal(extractJsonLd(html)?.title, 'Canvas & Travel Pack');
});
