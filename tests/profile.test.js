import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESENCES,
  formatProfileUser,
  formatProfileSettings,
  buildDisplayNamePatch,
  buildSettingsPatch,
  describeApplyResults,
} from '../src/utils/profile.js';

test('PRESENCES whitelist', () => {
  assert.deepEqual(PRESENCES, ['online', 'idle', 'dnd', 'invisible']);
});

test('formatProfileUser: migrated account', () => {
  const u = formatProfileUser({ id: '123', username: 'blue', discriminator: '0', display_name: 'Blue' });
  assert.equal(u.tag, 'blue');
  assert.equal(u.displayName, 'Blue');
  assert.equal(u.bot, false);
  assert.match(u.avatar, /embed\/avatars/);
});

test('formatProfileUser: legacy discriminator + global_name fallback', () => {
  const u = formatProfileUser({ id: '1', username: 'x', discriminator: '1234', global_name: 'GN' });
  assert.equal(u.tag, 'x#1234');
  assert.equal(u.displayName, 'GN');
});

test('formatProfileUser: bot and webhook flags block editing', () => {
  assert.equal(formatProfileUser({ id: '1', username: 'b', bot: true }).bot, true);
  assert.equal(formatProfileUser({ id: '1', username: 'w', webhook: true }).bot, true);
});

test('formatProfileSettings: normal payload', () => {
  assert.deepEqual(
    formatProfileSettings({ custom_status: { text: 'hi' }, status: 'dnd' }),
    { statusText: 'hi', presence: 'dnd' },
  );
});

test('formatProfileSettings: empty / unknown values degrade to null', () => {
  assert.deepEqual(formatProfileSettings({}), { statusText: null, presence: null });
  assert.equal(formatProfileSettings({ status: 'weird' }).presence, null);
  assert.deepEqual(formatProfileSettings({ custom_status: null, status: 'idle' }),
    { statusText: null, presence: 'idle' });
});

test('buildDisplayNamePatch: empty or unchanged input makes no patch', () => {
  assert.deepEqual(buildDisplayNamePatch('Old', ''), { patch: null, error: null });
  assert.deepEqual(buildDisplayNamePatch('Old', '   '), { patch: null, error: null });
  assert.deepEqual(buildDisplayNamePatch('Old', 'Old'), { patch: null, error: null });
  assert.deepEqual(buildDisplayNamePatch(undefined, 'New') .patch, { display_name: 'New' });
});

test('buildDisplayNamePatch: changed and trimmed input patches', () => {
  const r = buildDisplayNamePatch('Old', '  New  ');
  assert.deepEqual(r, { patch: { display_name: 'New' }, error: null });
});

test('buildDisplayNamePatch: over 32 chars is a validation error', () => {
  const r = buildDisplayNamePatch('Old', 'x'.repeat(33));
  assert.equal(r.patch, null);
  assert.match(r.error, /32/);
  assert.equal(buildDisplayNamePatch('Old', 'x'.repeat(32)).error, null);
});

test('buildSettingsPatch: nothing changed → no patch', () => {
  const cur = { statusText: 'a', presence: 'online' };
  assert.deepEqual(buildSettingsPatch(cur, {}), { patch: null, error: null });
  assert.deepEqual(buildSettingsPatch(cur, { statusText: 'a', presence: 'online' }), { patch: null, error: null });
  assert.deepEqual(buildSettingsPatch(null, { statusText: '', presence: '' }), { patch: null, error: null });
});

test('buildSettingsPatch: new status text builds a full custom_status object', () => {
  const r = buildSettingsPatch({ statusText: 'a', presence: 'online' }, { statusText: ' b ' });
  assert.deepEqual(r.patch, {
    custom_status: { text: 'b', expires_at: null, emoji_id: null, emoji_name: null },
  });
  assert.equal(r.error, null);
});

test('buildSettingsPatch: same status text makes no patch', () => {
  assert.deepEqual(
    buildSettingsPatch({ statusText: 'a', presence: 'online' }, { statusText: 'a' }).patch,
    null,
  );
});

test('buildSettingsPatch: clearStatus wins and nulls custom_status', () => {
  const r = buildSettingsPatch({ statusText: 'a', presence: 'online' },
    { statusText: 'b', clearStatus: true });
  assert.deepEqual(r.patch, { custom_status: null });
});

test('buildSettingsPatch: presence change patches status, unchanged presence does not', () => {
  assert.deepEqual(
    buildSettingsPatch({ statusText: 'a', presence: 'online' }, { presence: 'dnd' }).patch,
    { status: 'dnd' },
  );
  assert.deepEqual(
    buildSettingsPatch({ statusText: 'a', presence: 'dnd' }, { presence: 'dnd' }).patch,
    null,
  );
  // Unknown presence values are ignored, never forwarded.
  assert.deepEqual(
    buildSettingsPatch({ statusText: 'a', presence: 'online' }, { presence: 'evil' }).patch,
    null,
  );
});

test('buildSettingsPatch: over 128 chars is a validation error', () => {
  const r = buildSettingsPatch({ statusText: null, presence: null }, { statusText: 'x'.repeat(129) });
  assert.equal(r.patch, null);
  assert.match(r.error, /128/);
});

test('buildSettingsPatch: combined text + presence in one patch', () => {
  const r = buildSettingsPatch({ statusText: 'a', presence: 'online' },
    { statusText: 'b', presence: 'invisible' });
  assert.deepEqual(r.patch, {
    custom_status: { text: 'b', expires_at: null, emoji_id: null, emoji_name: null },
    status: 'invisible',
  });
});

test('describeApplyResults: success lines for each attempted group', () => {
  const lines = describeApplyResults({ name: { ok: true }, settings: { ok: true } });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].ok, true);
  assert.match(lines[0].text, /Display name updated/);
  assert.match(lines[1].text, /presence updated/);
});

test('describeApplyResults: failure lines carry the API error text', () => {
  const lines = describeApplyResults({
    name: { ok: false, captcha: true, error: 'captcha required' },
    settings: { ok: true },
  });
  assert.equal(lines[0].ok, false);
  assert.match(lines[0].text, /captcha required/);
  assert.equal(lines[1].ok, true);
});

test('describeApplyResults: unattempted groups are omitted', () => {
  assert.deepEqual(
    describeApplyResults({ name: null, settings: { ok: true } }).map((l) => l.ok),
    [true],
  );
  assert.deepEqual(describeApplyResults({}), []);
  assert.deepEqual(describeApplyResults(null), []);
});
