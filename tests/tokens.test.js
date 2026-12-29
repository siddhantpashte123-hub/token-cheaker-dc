import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maskToken, maskValue, parseTokens, avatarUrlFor, formatAccount } from '../src/utils/tokens.js';

test('maskToken keeps first 8 + last 4, fixed star run (length hidden)', () => {
  assert.equal(maskToken('abcdefghijklmnop'), 'abcdefgh********mnop');
  assert.equal(maskToken('a'.repeat(70)), 'aaaaaaaa********aaaa');
  assert.equal(maskToken('short'), '***');
  assert.equal(maskToken(''), '***');
});

test('maskValue mirrors length with bullets', () => {
  assert.equal(maskValue('a@b.com'), '•••••••');
  assert.equal(maskValue(''), '••••••••');
});

test('parseTokens splits lines, dedupes, strips Bearer/quotes/blank lines', () => {
  const input = [
    '  abc.def.ghi  ',
    'abc.def.ghi',
    '"quoted.token.here"',
    'Bearer bearer.token.value',
    '',
    'second,line,token',
  ].join('\n');
  assert.deepEqual(parseTokens(input), [
    'abc.def.ghi',
    'quoted.token.here',
    'bearer.token.value',
    'second',
    'line',
    'token',
  ]);
});

test('avatarUrlFor builds CDN urls and modern default avatars', () => {
  assert.equal(
    avatarUrlFor({ id: '123', avatar: 'abc' }),
    'https://cdn.discordapp.com/avatars/123/abc.png?size=256',
  );
  assert.equal(
    avatarUrlFor({ id: '123', avatar: 'a_xyz' }),
    'https://cdn.discordapp.com/avatars/123/a_xyz.gif?size=256',
  );
  // (user_id >> 22) % 6 for the default avatar ladder
  assert.match(avatarUrlFor({ id: '70368744177664', avatar: null }), /embed\/avatars\/\d\.png/);
});

test('formatAccount handles migrated usernames (no discriminator)', () => {
  const a = formatAccount({ username: 'neo', discriminator: '0', id: '42', avatar: null }, null);
  assert.equal(a.tag, 'neo');
  assert.equal(a.phoneLocked, null);
  const b = formatAccount({ username: 'old', discriminator: '0001', id: '42', avatar: null }, true);
  assert.equal(b.tag, 'old#0001');
  assert.equal(b.phoneLocked, true);
});
