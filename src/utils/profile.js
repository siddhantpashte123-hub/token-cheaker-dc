/**
 * Profile editing — display name, custom status, presence.
 * Single-account and user-initiated: it operates on the one token you paste.
 * Every request goes straight from the browser to Discord; the token never
 * touches our server (there is no profile API on the server side at all).
 */
import { avatarUrlFor } from './tokens.js';

const DISCORD_API = 'https://discord.com/api/v10';
const TIMEOUT_MS = 15000;

export const PRESENCES = ['online', 'idle', 'dnd', 'invisible'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function request(method, path, token, body, signal) {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  signal?.addEventListener?.('abort', () => timeout.abort(), { once: true });
  try {
    return await fetch(`${DISCORD_API}${path}`, {
      method,
      headers: {
        Authorization: token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      signal: timeout.signal,
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', () => timeout.abort());
  }
}

/** One polite retry on 429, mirroring the checker's behaviour. */
async function withRetry(method, path, token, body, signal) {
  let res = await request(method, path, token, body, signal);
  if (res.status === 429) {
    let retryAfter = 1;
    try {
      const b = await res.clone().json();
      retryAfter = Number(b.retry_after) || 1;
    } catch { /* keep default */ }
    await sleep(Math.min(Math.max(retryAfter, 0.5), 10) * 1000);
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    res = await request(method, path, token, body, signal);
  }
  return res;
}

async function readError(res) {
  try {
    const b = await res.json();
    if (b?.message) return `${b.message}${res.status ? ` (${res.status})` : ''}`;
  } catch { /* not JSON */ }
  return `Request failed${res.status ? ` (${res.status})` : ''}`;
}

/** Normalise a /users/@me payload into the shape the profile UI renders. */
export function formatProfileUser(data) {
  const migrated = !data.discriminator || data.discriminator === '0';
  return {
    id: data.id,
    username: data.username,
    tag: migrated ? data.username : `${data.username}#${data.discriminator}`,
    displayName: data.display_name ?? data.global_name ?? null,
    avatar: avatarUrlFor(data),
    bot: Boolean(data.bot || data.webhook),
  };
}

/** Normalise the parts of /users/@me/settings the profile UI edits. */
export function formatProfileSettings(data) {
  return {
    statusText: data?.custom_status?.text ?? null,
    presence: PRESENCES.includes(data?.status) ? data.status : null,
  };
}

/** Fetch account + client settings for one token. */
export async function loadProfile(token, signal) {
  try {
    const res = await withRetry('GET', '/users/@me', token, null, signal);
    if (res.status === 429) return { ok: false, kind: 'rate-limited' };
    if (!res.ok) {
      return { ok: false, kind: 'invalid', status: res.status, error: await readError(res) };
    }
    const data = await res.json();
    if (!data?.username) return { ok: false, kind: 'invalid', status: res.status };

    // Settings are optional: bots can't have them, and some tokens may be
    // restricted — the UI degrades to display-name-only in that case.
    let settings = null;
    if (!data.bot && !data.webhook) {
      try {
        const sres = await withRetry('GET', '/users/@me/settings', token, null, signal);
        if (sres.ok) settings = formatProfileSettings(await sres.json());
      } catch { /* optional — ignore */ }
    }

    return { ok: true, user: formatProfileUser(data), settings };
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, kind: 'aborted' };
    return { ok: false, kind: 'error', error: String(e?.message || e) };
  }
}

/**
 * Pure: display-name patch builder.
 * Empty or unchanged input → no patch. >32 chars → validation error.
 */
export function buildDisplayNamePatch(current, next) {
  const value = String(next ?? '').trim();
  if (!value || value === String(current ?? '')) return { patch: null, error: null };
  if (value.length > 32) return { patch: null, error: 'Display name is limited to 32 characters.' };
  return { patch: { display_name: value }, error: null };
}

/**
 * Pure: settings patch builder (custom status text, clear status, presence).
 * Only fields that actually differ from `current` end up in the patch.
 */
export function buildSettingsPatch(current, { statusText, clearStatus, presence }) {
  const patch = {};
  const text = String(statusText ?? '').trim();

  if (clearStatus) {
    patch.custom_status = null;
  } else if (text && text !== String(current?.statusText ?? '')) {
    if (text.length > 128) return { patch: null, error: 'Custom status is limited to 128 characters.' };
    patch.custom_status = { text, expires_at: null, emoji_id: null, emoji_name: null };
  }

  if (presence && presence !== current?.presence && PRESENCES.includes(presence)) {
    patch.status = presence;
  }

  return Object.keys(patch).length ? { patch, error: null } : { patch: null, error: null };
}

/**
 * Apply profile changes for one token.
 * `current`: { user, settings } as returned by loadProfile.
 * `changes`: { displayName, statusText, clearStatus, presence }
 * Returns the freshly loaded profile so the UI always shows real state.
 */
export async function applyProfile(token, current, changes, signal) {
  const name = buildDisplayNamePatch(current?.user?.displayName, changes.displayName);
  if (name.error) return { ok: false, kind: 'validation', error: name.error };
  const settings = buildSettingsPatch(current?.settings, changes);
  if (settings.error) return { ok: false, kind: 'validation', error: settings.error };

  if (!name.patch && !settings.patch) return { ok: false, kind: 'empty' };

  try {
    if (name.patch) {
      const res = await withRetry('PATCH', '/users/@me', token, name.patch, signal);
      if (res.status === 429) return { ok: false, kind: 'rate-limited', error: await readError(res) };
      if (!res.ok) return { ok: false, kind: 'error', error: await readError(res) };
    }
    if (settings.patch) {
      const res = await withRetry('PATCH', '/users/@me/settings', token, settings.patch, signal);
      if (res.status === 429) return { ok: false, kind: 'rate-limited', error: await readError(res) };
      if (!res.ok) return { ok: false, kind: 'error', error: await readError(res) };
    }

    const fresh = await loadProfile(token, signal);
    if (!fresh.ok) {
      return { ok: false, kind: 'error', error: 'Applied, but the reload failed — press Load to recheck.' };
    }
    return { ok: true, user: fresh.user, settings: fresh.settings };
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, kind: 'aborted' };
    return { ok: false, kind: 'error', error: String(e?.message || e) };
  }
}
