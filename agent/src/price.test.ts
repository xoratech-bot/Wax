import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toUsdCents } from './price.js';

test('parses valid USD prices as integer cents', () => {
  const cases: [unknown, number | null][] = [
    ['$1,599.99', 159999],
    ['USD 17.99', 1799],
    [12.99, 1299],
    ['0.10', 10],
    ['1.2', 120],
    ['', null],
    ['not a price', null],
    ['$1.234', null],
    ['€12.99', null],
    ['12.99 EUR', null],
    [0, null],
    [-5, null],
    [null, null],
    [undefined, null],
  ];
  for (const [input, expected] of cases) {
    assert.equal(toUsdCents(input), expected, String(input));
  }
});
