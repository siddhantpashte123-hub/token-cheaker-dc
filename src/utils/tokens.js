/**
 * Pure token/account helpers — no DOM, no network.
 * Kept separate from the UI so they can be unit-tested with `node --test`.
 */

/** Mask a token for display: first 8 + fixed 8 stars + last 4 (length hidden too). */
export function maskToken(token) {
  if (!token || token.length < 12) return '***';
  return `${token.slice(0, 8)}********${token.slice(-4)}`;
}

/** Mask a sensitive value (email/phone) with bullets of the same length. */
export function maskValue(value) {
  return '•'.repeat(String(value ?? '').length || 8);
}

/**
 * Parse raw textarea/file content into a clean, de-duplicated token list.
 * Accepts one token per line (commas/semicolons also work), strips
 * surrounding quotes and a leading "Bearer " if present.
 */
export function parseTokens(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text ?? '').split(/[\n\r,;]+/)) {
    let t = raw.trim().replace(/^["']|["']$/g, '').trim();
    if (/^bearer\s+/i.test(t)) t = t.replace(/^bearer\s+/i, '').trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

/**
 * Discord snowflake ID → Date (epoch 2015-01-01T00:00:00Z).
 * Returns null for anything that is not a valid snowflake string.
 */
export function snowflakeToDate(id) {
  const raw = String(id ?? '').trim();
  // Strict guard: only plain non-negative integer strings are snowflakes.
  // (BigInt('') is 0n in some engines, which would fake the epoch date.)
  if (!/^\d+$/.test(raw)) return null;
  try {
    const ms = (BigInt(raw) >> 22n) + 1420070400000n;
    const d = new Date(Number(ms));
    return Number.isFinite(d.getTime()) ? d : null;
  } catch {
    return null;
  }
}

/**
 * Discord avatar URL for a /users/@me payload.
 * New-style default avatars: (user_id >> 22) % 6.
 * Legacy (with discriminator): discriminator % 5.
 */
export function avatarUrlFor(user) {
  if (!user?.id) return 'https://cdn.discordapp.com/embed/avatars/0.png?size=256';
  if (user.avatar) {
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=256`;
  }
  let index = 0;
  try {
    index = Number(BigInt(user.id) >> 22n) % 6;
  } catch {
    index = Number(user.discriminator ?? 0) % 5;
  }
  return `https://cdn.discordapp.com/embed/avatars/${index}.png?size=256`;
}

/**
 * Normalise a Discord /users/@me payload into the shape the UI renders.
 * `phoneLocked`: true | false | null (null = could not determine).
 */
export function formatAccount(data, phoneLocked = null) {
  const migrated = !data.discriminator || data.discriminator === '0';
  return {
    tag: migrated ? data.username : `${data.username}#${data.discriminator}`,
    username: data.username,
    discriminator: data.discriminator ?? '0',
    email: data.email || 'no email',
    verified: data.verified ? 'Email verified' : 'Email not verified',
    id: data.id,
    locale: data.locale || 'unknown',
    phone: data.phone || 'no phone',
    phoneLocked,
    avatar: avatarUrlFor(data),
    accentColor: typeof data.accent_color === 'number' ? data.accent_color : null,
    createdAt: snowflakeToDate(data.id)?.toISOString() ?? null,
  };
}
