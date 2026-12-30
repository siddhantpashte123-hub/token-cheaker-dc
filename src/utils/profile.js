/**
 * Profile editing — display name, custom status, presence.
 * Single-account and user-initiated: it operates on the one token you paste.
 * Every request goes straight from the browser to Discord; the token never
 * touches our server (there is no profile API on the server side at all).
 *
 * Known Discord behaviour (documented, not a bug here): display-name writes
 * are protected by an anti-abuse hCaptcha challenge when the request does
 * not come from an official client — the API answers 400 with a
 * `captcha_key` payload and NO `message` field. We detect that shape and
 * surface an honest, actionable message. Custom status / presence writes
 * are not challenged this way.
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

/** Pull readable messages out of Discord's nested `errors` object (50035). */
function collectFieldErrors(errors) {
  const out = [];
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node._errors)) {
      for (const e of node._errors) if (e?.message) out.push(e.message);
    } else {
      for (const v of Object.values(node)) visit(v);
    }
  };
  visit(errors);
  return out.join(', ');
}

/**
 * Read a Discord error response into { error, captcha }.
 * The captcha challenge body has no `message` field — it must be detected
 * by its own keys, otherwise it degrades to a useless generic failure.
 */
async function readError(res) {
  try {
    const b = await res.json();
    if (b?.captcha_key || b?.captcha_service || b?.captcha_sitekey) {
      return {
        captcha: true,
        error: 'Discord is requiring a captcha for this change (anti-abuse). '
          + 'Change it once in the official Discord app and save — after that '
          + 'it usually works normally again.',
      };
    }
    const extra = b?.errors ? collectFieldErrors(b.errors) : '';
    if (b?.message || extra) {
      const text = [b?.message, extra].filter(Boolean).join(' — ');
      return { captcha: false, error: `${text} (${res.status})` };
    }
  } catch { /* not JSON */ }
  return { captcha: false, error: `Request failed${res.status ? ` (${res.status})` : ''}` };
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
      const err = await readError(res);
      return { ok: false, kind: 'invalid', status: res.status, error: err.error, captcha: err.captcha };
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
 * Apply profile changes for one token, field-group by field-group.
 * `current`: { user, settings } as returned by loadProfile.
 * `changes`: { displayName, statusText, clearStatus, presence }
 *
 * The two writes are INDEPENDENT: if the display-name patch fails (e.g.
 * captcha challenge), the status/presence patch still runs — one blocked
 * field never blocks the others. Returns a per-field `results` report and,
 * when readable, the freshly loaded profile so the UI shows real state.
 */
export async function applyProfile(token, current, changes, signal) {
  const name = buildDisplayNamePatch(current?.user?.displayName, changes.displayName);
  if (name.error) return { ok: false, kind: 'validation', error: name.error };
  const settings = buildSettingsPatch(current?.settings, changes);
  if (settings.error) return { ok: false, kind: 'validation', error: settings.error };

  if (!name.patch && !settings.patch) return { ok: false, kind: 'empty' };

  // Per-field report: { ok: true } | { ok: false, error, captcha? } | null (not attempted).
  const report = { name: null, settings: null };
  try {
    if (name.patch) {
      const res = await withRetry('PATCH', '/users/@me', token, name.patch, signal);
      report.name = res.ok ? { ok: true } : await readError(res);
    }
    if (signal?.aborted) return { ok: false, kind: 'aborted', results: report };

    if (settings.patch) {
      const res = await withRetry('PATCH', '/users/@me/settings', token, settings.patch, signal);
      report.settings = res.ok ? { ok: true } : await readError(res);
    }
    if (signal?.aborted) return { ok: false, kind: 'aborted', results: report };

    const failed = (report.name && !report.name.ok) || (report.settings && !report.settings.ok);
    const fresh = await loadProfile(token, signal);

    if (fresh.ok) {
      return {
        ok: !failed,
        kind: failed ? 'partial' : 'applied',
        results: report,
        user: fresh.user,
        settings: fresh.settings,
      };
    }
    // Writes went through but the reload failed — report per-field anyway.
    return { ok: !failed, kind: failed ? 'partial' : 'applied', results: report };
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, kind: 'aborted', results: report };
    return { ok: false, kind: 'error', error: String(e?.message || e), results: report };
  }
}

/** Pure: turn a per-field report into UI-facing result lines. */
export function describeApplyResults(report) {
  const lines = [];
  if (report?.name) {
    lines.push(report.name.ok
      ? { ok: true, text: 'Display name updated.' }
      : { ok: false, text: `Display name not changed — ${report.name.error}` });
  }
  if (report?.settings) {
    lines.push(report.settings.ok
      ? { ok: true, text: 'Custom status / presence updated.' }
      : { ok: false, text: `Custom status / presence not changed — ${report.settings.error}` });
  }
  return lines;
}
