import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constantTimeEqual, hashEmailCode, makeEmailCode, newSessionToken, normalizeEmail } from './auth.js';

test('email normalization validates and canonicalizes addresses', () => {
  assert.equal(normalizeEmail(' USER@Example.COM '), 'user@example.com');
  assert.equal(normalizeEmail('not an email'), null);
  assert.equal(normalizeEmail('x'.repeat(250) + '@example.com'), null);
});

test('email codes are 8 digits and their hashes bind the email and code', () => {
  const code = makeEmailCode();
  assert.match(code, /^\d{8}$/);
  const hash = hashEmailCode('person@example.com', code, 'a sufficiently long secret pepper');
  assert.equal(constantTimeEqual(hash, hashEmailCode('person@example.com', code, 'a sufficiently long secret pepper')), true);
  assert.equal(constantTimeEqual(hash, hashEmailCode('other@example.com', code, 'a sufficiently long secret pepper')), false);
});

test('session tokens are opaque and URL-safe', () => {
  const token = newSessionToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(token, newSessionToken());
});
