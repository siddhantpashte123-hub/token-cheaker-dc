/**
 * Profile editing — display name, bio, avatar, custom status, presence,
 * theme, locale. Single-account and user-initiated: it operates on the one
 * token you paste. Every request goes straight from the browser to Discord;
 * the token never touches our server (there is no profile API server-side).
 *
 * Known Discord behaviour (documented, not a bug here): display-name/avatar
 * writes can be protected by an anti-abuse hCaptcha challenge when the
 * request does not come from an official client — the API answers 400 with
 * a `captcha_key` payload and NO `message` field. We detect that shape and
 * surface an honest, actionable message. Bio / status / presence / theme /
 * locale writes are not challenged this way.
 */
import { avatarUrlFor, snowflakeToDate } from './tokens.js';

const DISCORD_API = 'https://discord.com/api/v10';
const TIMEOUT_MS = 15000;

export const PRESENCES = ['online', 'idle', 'dnd', 'invisible'];
export const THEMES = ['dark', 'light'];
export const BIO_MAX = 380;

// Discord client locales the UI offers. Unknown values are never sent.
export const LOCALES = [
  'en-US', 'en-GB', 'hi', 'bg', 'cs', 'da', 'de', 'el', 'es-ES', 'es-419',
  'et', 'fi', 'fr', 'hu', 'id', 'it', 'ja', 'ko', 'lt', 'nl', 'no', 'pl',
  'pt-BR', 'ro', 'ru', 'sk', 'sv', 'th', 'tr', 'uk', 'vi', 'zh-CN', 'zh-TW',
];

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
    bio: String(data.bio ?? ''),
    avatar: avatarUrlFor(data),
    hasCustomAvatar: Boolean(data.avatar),
    banner: data.banner
      ? `https://cdn.discordapp.com/banners/${data.id}/${data.banner}.${data.banner.startsWith('a_') ? 'gif' : 'png'}?size=600`
      : null,
    accentColor: typeof data.accent_color === 'number' ? data.accent_color : null,
    createdAt: snowflakeToDate(data.id)?.toISOString() ?? null,
    mfa: Boolean(data.mfa_enabled),
    bot: Boolean(data.bot || data.webhook),
  };
}

/** Normalise the parts of /users/@me/settings the profile UI edits. */
export function formatProfileSettings(data) {
  return {
    statusText: data?.custom_status?.text ?? null,
    presence: PRESENCES.includes(data?.status) ? data.status : null,
    theme: THEMES.includes(data?.theme) ? data.theme : null,
    locale: typeof data?.locale === 'string' && LOCALES.includes(data.locale) ? data.locale : null,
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
    // restricted — the UI degrades to profile-details-only in that case.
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
 * Pure: user-object patch builder — display name, bio, avatar all live on
 * PATCH /users/@me, so they go out as ONE request. `parts` lists what the
 * patch contains, for the per-field result report.
 */
export function buildUserPatch(currentUser, { displayName, bio, clearBio, avatarDataUri, removeAvatar }) {
  const patch = {};
  const parts = [];

  const name = buildDisplayNamePatch(currentUser?.displayName, displayName);
  if (name.error) return { patch: null, error: name.error, parts: [] };
  if (name.patch) {
    Object.assign(patch, name.patch);
    parts.push('display name');
  }

  const nextBio = String(bio ?? '').trim();
  if (clearBio) {
    if (nextBio) return { patch: null, error: 'Pick either a new bio or clear it — not both.', parts: [] };
    if (String(currentUser?.bio ?? '')) {
      patch.bio = '';
      parts.push('bio removed');
    }
  } else if (nextBio && nextBio !== String(currentUser?.bio ?? '')) {
    if (nextBio.length > BIO_MAX) {
      return { patch: null, error: `Bio is limited to ${BIO_MAX} characters.`, parts: [] };
    }
    patch.bio = nextBio;
    parts.push('bio');
  }

  if (removeAvatar && avatarDataUri) {
    return { patch: null, error: 'Pick either a new avatar or remove it — not both.', parts: [] };
  }
  if (removeAvatar) {
    if (currentUser?.hasCustomAvatar) {
      patch.avatar = null;
      parts.push('avatar removed');
    }
  } else if (avatarDataUri) {
    if (!String(avatarDataUri).startsWith('data:image/')) {
      return { patch: null, error: 'Avatar must be an image file.', parts: [] };
    }
    patch.avatar = avatarDataUri;
    parts.push('avatar upload');
  }

  return Object.keys(patch).length ? { patch, error: null, parts } : { patch: null, error: null, parts: [] };
}

/**
 * Pure: settings patch builder (custom status, clear status, presence,
 * theme, locale). Only fields that actually differ from `current` are sent.
 * `parts` names exactly what the patch contains, for the result report.
 */
export function buildSettingsPatch(current, { statusText, clearStatus, presence, theme, locale }) {
  const patch = {};
  const parts = [];
  const text = String(statusText ?? '').trim();

  if (clearStatus) {
    if (String(current?.statusText ?? '')) {
      patch.custom_status = null;
      parts.push('status removed');
    }
  } else if (text && text !== String(current?.statusText ?? '')) {
    if (text.length > 128) return { patch: null, error: 'Custom status is limited to 128 characters.', parts: [] };
    patch.custom_status = { text, expires_at: null, emoji_id: null, emoji_name: null };
    parts.push('status text');
  }

  if (presence && presence !== current?.presence && PRESENCES.includes(presence)) {
    patch.status = presence;
    parts.push('presence');
  }

  if (theme && theme !== current?.theme && THEMES.includes(theme)) {
    patch.theme = theme;
    parts.push('theme');
  }

  if (locale && locale !== current?.locale && LOCALES.includes(locale)) {
    patch.locale = locale;
    parts.push('language');
  }

  return Object.keys(patch).length ? { patch, error: null, parts } : { patch: null, error: null, parts: [] };
}

/**
 * Apply profile changes for one token, patch by patch.
 * `current`: { user, settings } as returned by loadProfile.
 * `changes`: { displayName, bio, clearBio, avatarDataUri, removeAvatar,
 *              statusText, clearStatus, presence, theme, locale }
 *
 * The two writes are INDEPENDENT: if the user-object patch fails (e.g.
 * captcha challenge), the settings patch still runs — one blocked field
 * never blocks the others. Returns a per-field `results` report and, when
 * readable, the freshly loaded profile so the UI shows real state.
 */
export async function applyProfile(token, current, changes, signal) {
  const user = buildUserPatch(current?.user, changes);
  if (user.error) return { ok: false, kind: 'validation', error: user.error };
  const settings = buildSettingsPatch(current?.settings, changes);
  if (settings.error) return { ok: false, kind: 'validation', error: settings.error };

  if (!user.patch && !settings.patch) return { ok: false, kind: 'empty' };

  // Per-field report: { ok: true, parts? } | { ok: false, error, captcha? } | null (not attempted).
  const report = { user: null, settings: null };
  try {
    if (user.patch) {
      const res = await withRetry('PATCH', '/users/@me', token, user.patch, signal);
      report.user = res.ok ? { ok: true, parts: user.parts } : await readError(res);
    }
    if (signal?.aborted) return { ok: false, kind: 'aborted', results: report };

    if (settings.patch) {
      const res = await withRetry('PATCH', '/users/@me/settings', token, settings.patch, signal);
      report.settings = res.ok ? { ok: true, parts: settings.parts } : await readError(res);
    }
    if (signal?.aborted) return { ok: false, kind: 'aborted', results: report };

    const failed = (report.user && !report.user.ok) || (report.settings && !report.settings.ok);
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
  if (report?.user) {
    lines.push(report.user.ok
      ? {
          ok: true,
          text: `Profile details updated${report.user.parts?.length ? ` — ${report.user.parts.join(', ')}` : ''}.`,
        }
      : { ok: false, text: `Profile details not changed — ${report.user.error}` });
  }
  if (report?.settings) {
    lines.push(report.settings.ok
      ? {
          ok: true,
          text: `Status / preferences updated${report.settings.parts?.length ? ` — ${report.settings.parts.join(', ')}` : ''}.`,
        }
      : { ok: false, text: `Status / presence not changed — ${report.settings.error}` });
  }
  return lines;
}
