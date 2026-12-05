// Test vectors for docs/INTERFACES.md section 2. Copy these into web/ and extension/ tests too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUrl, productHash } from './normalize.js';

const cases: [string, string][] = [
  [
    'https://DEMO.WAX.PAGES.DEV/products/everyday-backpack/?aff=partner#details',
    'https://demo.wax.pages.dev/products/everyday-backpack',
  ],
  ['https://demo.wax.pages.dev/products/aurora-anc-headphones/', 'https://demo.wax.pages.dev/products/aurora-anc-headphones'],
  ['https://demo.wax.pages.dev/', 'https://demo.wax.pages.dev/'],
  ['https://demo.wax.pages.dev:443/products/item', 'https://demo.wax.pages.dev/products/item'],
  ['http://shop.example.com:8080/a', 'https://shop.example.com/a'],
  ['http://localhost:3001/products/pulse-2-smartwatch?aff=wax', 'http://localhost:3001/products/pulse-2-smartwatch'],
  ['http://127.0.0.1:3001/products/r5-robot-vacuum/', 'http://127.0.0.1:3001/products/r5-robot-vacuum'],
];

test('normalizeUrl', () => {
  for (const [input, expected] of cases) assert.equal(normalizeUrl(input), expected, input);
});

test('normalizeUrl is idempotent', () => {
  for (const [, expected] of cases) assert.equal(normalizeUrl(expected), expected);
});

test('productHash is sha256 hex of the normalized URL', () => {
  assert.equal(
    productHash('https://demo.wax.pages.dev/products/everyday-backpack'),
    'dbdd9dae0931bffd388837d69273a45b939b440a49605460fb7073043bb03175',
  );
});
