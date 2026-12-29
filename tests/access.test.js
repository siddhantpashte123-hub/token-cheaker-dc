import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeKey, formatKey, fnv1a, verifyKey } from '../src/utils/access.js';

test('normalizeKey strips separators/spaces and uppercases', () => {
  assert.equal(normalizeKey('blue-ggnx'), 'BLUEGGNX');
  assert.equal(normalizeKey(' blue ggnx '), 'BLUEGGNX');
  assert.equal(normalizeKey('BLUEGGNX'), 'BLUEGGNX');
});

test('formatKey renders XXXX-XXXX', () => {
  assert.equal(formatKey('blue'), 'BLUE');
  assert.equal(formatKey('blueggnx'), 'BLUE-GGNX');
  assert.equal(formatKey('blue-ggnx-extra'), 'BLUE-GGNX'); // capped at 8 chars
});

test('fnv1a matches the configured fallback hash', () => {
  assert.equal(fnv1a('BLUEGGNX'), '9fdfbbd5');
});

test('verifyKey accepts the configured key (any formatting/case)', async () => {
  assert.equal(await verifyKey('blue-ggnx'), true);
  assert.equal(await verifyKey('BLUEGGNX'), true);
  assert.equal(await verifyKey('Blue Ggnx'), true);
});

test('verifyKey rejects wrong or short keys', async () => {
  assert.equal(await verifyKey('blue-ggn1'), false);
  assert.equal(await verifyKey('wrong-key'), false);
  assert.equal(await verifyKey('blue'), false);
  assert.equal(await verifyKey(''), false);
});
