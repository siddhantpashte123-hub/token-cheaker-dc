import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESENCES,
  THEMES,
  LOCALES,
  BIO_MAX,
  formatProfileUser,
  formatProfileSettings,
  buildDisplayNamePatch,
  buildUserPatch,
  buildSettingsPatch,
  describeApplyResults,
} from '../src/utils/profile.js';

const DATA_URI = 'data:image/png;base64,iVBORw0KGgo=';

test('constants whitelists', () => {
  assert.deepEqual(PRESENCES, ['online', 'idle', 'dnd', 'invisible']);
  assert.deepEqual(THEMES, ['dark', 'light']);
  assert.ok(LOCALES.includes('en-US'));
  assert.ok(LOCALES.includes('hi'));
  assert.equal(BIO_MAX, 380);
});

test('formatProfileUser: migrated account', () => {
  const u = formatProfileUser({ id: '123', username: 'blue', discriminator: '0', display_name: 'Blue' });
  assert.equal(u.tag, 'blue');
  assert.equal(u.displayName, 'Blue');
  assert.equal(u.bot, false);
  assert.equal(u.hasCustomAvatar, false);
  assert.equal(u.bio, '');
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

test('formatProfileUser: bio, mfa, accent color, banner, createdAt', () => {
  const u = formatProfileUser({
    id: '0',
    username: 'x',
    bio: 'hello',
    mfa_enabled: true,
    accent_color: 0x5865f2,
    avatar: 'abc',
    banner: 'bcd',
  });
  assert.equal(u.bio, 'hello');
  assert.equal(u.mfa, true);
  assert.equal(u.accentColor, 0x5865f2);
  assert.equal(u.hasCustomAvatar, true);
  assert.match(u.banner, /cdn\.discordapp\.com\/banners\/0\/bcd\.png/);
  assert.equal(u.createdAt, '2015-01-01T00:00:00.000Z');
});

test('formatProfileSettings: normal payload', () => {
  assert.deepEqual(
    formatProfileSettings({ custom_status: { text: 'hi' }, status: 'dnd', theme: 'dark', locale: 'en-US' }),
    { statusText: 'hi', presence: 'dnd', theme: 'dark', locale: 'en-US' },
  );
});

test('formatProfileSettings: empty / unknown values degrade to null', () => {
  assert.deepEqual(formatProfileSettings({}), { statusText: null, presence: null, theme: null, locale: null });
  assert.equal(formatProfileSettings({ status: 'weird' }).presence, null);
  assert.equal(formatProfileSettings({ theme: 'sepia' }).theme, null);
  assert.equal(formatProfileSettings({ locale: 'tlh' }).locale, null);
});

test('buildDisplayNamePatch: empty or unchanged input makes no patch', () => {
  assert.deepEqual(buildDisplayNamePatch('Old', ''), { patch: null, error: null });
  assert.deepEqual(buildDisplayNamePatch('Old', '   '), { patch: null, error: null });
  assert.deepEqual(buildDisplayNamePatch('Old', 'Old'), { patch: null, error: null });
  assert.equal(buildDisplayNamePatch(undefined, 'New').patch.display_name, 'New');
});

test('buildDisplayNamePatch: over 32 chars is a validation error', () => {
  const r = buildDisplayNamePatch('Old', 'x'.repeat(33));
  assert.equal(r.patch, null);
  assert.match(r.error, /32/);
  assert.equal(buildDisplayNamePatch('Old', 'x'.repeat(32)).error, null);
});

test('buildUserPatch: nothing changed → no patch', () => {
  const cur = { displayName: 'A', bio: 'b', hasCustomAvatar: true };
  assert.deepEqual(buildUserPatch(cur, {}), { patch: null, error: null, parts: [] });
  assert.deepEqual(buildUserPatch(cur, { displayName: 'A', bio: 'b' }).patch, null);
});

test('buildUserPatch: display name only', () => {
  const r = buildUserPatch({ displayName: 'A' }, { displayName: 'B' });
  assert.deepEqual(r.patch, { display_name: 'B' });
  assert.deepEqual(r.parts, ['display name']);
  assert.equal(r.error, null);
});

test('buildUserPatch: bio change, clear bio, and the 380 limit', () => {
  const cur = { displayName: 'A', bio: 'old bio' };
  const r1 = buildUserPatch(cur, { bio: 'new bio' });
  assert.deepEqual(r1.patch, { bio: 'new bio' });
  assert.deepEqual(r1.parts, ['bio']);

  const r2 = buildUserPatch(cur, { clearBio: true });
  assert.deepEqual(r2.patch, { bio: '' });
  assert.deepEqual(r2.parts, ['bio removed']);

  // No current bio → clearing is a no-op
  assert.deepEqual(buildUserPatch({ bio: '' }, { clearBio: true }).patch, null);

  // Clear + new text together is invalid
  assert.match(buildUserPatch(cur, { bio: 'x', clearBio: true }).error, /not both/);

  const long = 'x'.repeat(381);
  assert.match(buildUserPatch(cur, { bio: long }).error, /380/);
  assert.equal(buildUserPatch(cur, { bio: 'x'.repeat(380) }).error, null);
});

test('buildUserPatch: avatar upload, remove, and conflict handling', () => {
  const r1 = buildUserPatch({}, { avatarDataUri: DATA_URI });
  assert.deepEqual(r1.patch, { avatar: DATA_URI });
  assert.deepEqual(r1.parts, ['avatar upload']);

  const r2 = buildUserPatch({ hasCustomAvatar: true }, { removeAvatar: true });
  assert.deepEqual(r2.patch, { avatar: null });
  assert.deepEqual(r2.parts, ['avatar removed']);

  // No custom avatar → remove is a no-op
  assert.deepEqual(buildUserPatch({}, { removeAvatar: true }).patch, null);

  // Both together is invalid
  assert.match(
    buildUserPatch({ hasCustomAvatar: true }, { avatarDataUri: DATA_URI, removeAvatar: true }).error,
    /not both/,
  );

  // Non-image data URI is rejected
  assert.match(buildUserPatch({}, { avatarDataUri: 'data:text/html;base64,AA==' }).error, /image/);
});

test('buildUserPatch: combined name + bio + avatar is one patch', () => {
  const r = buildUserPatch({ displayName: 'A', bio: '' }, { displayName: 'B', bio: 'b', avatarDataUri: DATA_URI });
  assert.deepEqual(r.patch, { display_name: 'B', bio: 'b', avatar: DATA_URI });
  assert.deepEqual(r.parts, ['display name', 'bio', 'avatar upload']);
});

test('buildUserPatch: display-name validation errors propagate', () => {
  assert.match(buildUserPatch({ displayName: 'A' }, { displayName: 'x'.repeat(33) }).error, /32/);
});

test('buildSettingsPatch: nothing changed → no patch', () => {
  const cur = { statusText: 'a', presence: 'online', theme: 'dark', locale: 'en-US' };
  assert.deepEqual(buildSettingsPatch(cur, {}), { patch: null, error: null, parts: [] });
  assert.deepEqual(
    buildSettingsPatch(cur, { statusText: 'a', presence: 'online', theme: 'dark', locale: 'en-US' }).patch,
    null,
  );
  assert.deepEqual(buildSettingsPatch(null, { statusText: '', presence: '', theme: '', locale: '' }).patch, null);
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

test('buildSettingsPatch: presence change patches status, unchanged/unknown ignored', () => {
  assert.deepEqual(
    buildSettingsPatch({ statusText: 'a', presence: 'online' }, { presence: 'dnd' }).patch,
    { status: 'dnd' },
  );
  assert.deepEqual(
    buildSettingsPatch({ statusText: 'a', presence: 'dnd' }, { presence: 'dnd' }).patch,
    null,
  );
  assert.deepEqual(
    buildSettingsPatch({ statusText: 'a', presence: 'online' }, { presence: 'evil' }).patch,
    null,
  );
});

test('buildSettingsPatch: theme and locale changes, unknown values ignored', () => {
  const cur = { theme: 'dark', locale: 'en-US' };
  assert.deepEqual(buildSettingsPatch(cur, { theme: 'light' }).patch, { theme: 'light' });
  assert.deepEqual(buildSettingsPatch(cur, { theme: 'dark' }).patch, null);
  assert.deepEqual(buildSettingsPatch(cur, { theme: 'sepia' }).patch, null);
  assert.deepEqual(buildSettingsPatch(cur, { locale: 'hi' }).patch, { locale: 'hi' });
  assert.deepEqual(buildSettingsPatch(cur, { locale: 'en-US' }).patch, null);
  assert.deepEqual(buildSettingsPatch(cur, { locale: 'tlh-Klingon' }).patch, null);
});

test('buildSettingsPatch: over 128 chars is a validation error', () => {
  const r = buildSettingsPatch({ statusText: null, presence: null }, { statusText: 'x'.repeat(129) });
  assert.equal(r.patch, null);
  assert.match(r.error, /128/);
});

test('buildSettingsPatch: combined text + presence + theme + locale in one patch', () => {
  const r = buildSettingsPatch(
    { statusText: 'a', presence: 'online', theme: 'dark', locale: 'en-US' },
    { statusText: 'b', presence: 'invisible', theme: 'light', locale: 'hi' },
  );
  assert.deepEqual(r.patch, {
    custom_status: { text: 'b', expires_at: null, emoji_id: null, emoji_name: null },
    status: 'invisible',
    theme: 'light',
    locale: 'hi',
  });
});

test('describeApplyResults: success lines for each attempted patch', () => {
  const lines = describeApplyResults({
    user: { ok: true, parts: ['display name', 'bio'] },
    settings: { ok: true },
  });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].ok, true);
  assert.match(lines[0].text, /Profile details updated — display name, bio/);
  assert.match(lines[1].text, /preferences updated/);
});

test('describeApplyResults: failure lines carry the API error text', () => {
  const lines = describeApplyResults({
    user: { ok: false, captcha: true, error: 'captcha required' },
    settings: { ok: true },
  });
  assert.equal(lines[0].ok, false);
  assert.match(lines[0].text, /captcha required/);
  assert.equal(lines[1].ok, true);
});

test('describeApplyResults: unattempted patches are omitted', () => {
  assert.deepEqual(
    describeApplyResults({ user: null, settings: { ok: true } }).map((l) => l.ok),
    [true],
  );
  assert.deepEqual(describeApplyResults({}), []);
  assert.deepEqual(describeApplyResults(null), []);
});

test('buildSettingsPatch: parts name exactly what the patch contains', () => {
  const r = buildSettingsPatch(
    { statusText: 'old', presence: 'online', theme: 'dark', locale: 'en-US' },
    { statusText: 'new status', presence: 'dnd', theme: 'light', locale: 'hi' },
  );
  assert.deepEqual(r.parts, ['status text', 'presence', 'theme', 'language']);

  const cleared = buildSettingsPatch(
    { statusText: 'old', presence: 'online', theme: 'dark', locale: 'en-US' },
    { clearStatus: true },
  );
  assert.deepEqual(cleared.patch, { custom_status: null });
  assert.deepEqual(cleared.parts, ['status removed']);

  // Clearing when there is no status is a full no-op now
  const noop = buildSettingsPatch(
    { statusText: null, presence: 'online', theme: 'dark', locale: 'en-US' },
    { clearStatus: true },
  );
  assert.deepEqual(noop.patch, null);
  assert.deepEqual(noop.parts, []);
});

test('describeApplyResults: settings success line lists exact parts', () => {
  const lines = describeApplyResults({
    user: null,
    settings: { ok: true, parts: ['status text', 'theme'] },
  });
  assert.equal(lines.length, 1);
  assert.match(lines[0].text, /Status \/ preferences updated — status text, theme/);
});
