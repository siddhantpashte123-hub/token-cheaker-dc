/**
 * Access-key gate helpers.
 *
 * The expected key itself is never stored in the bundle — only hashes of it.
 * - Secure contexts (HTTPS / localhost): SHA-256 via crypto.subtle.
 * - Plain-HTTP VPS fallback (crypto.subtle unavailable): FNV-1a hash.
 *
 * Honest limitation: this is a fully static site (Vercel / nginx), so this
 * gate is a premium lock screen, not server-grade authentication. Anyone
 * with the deployed JS can in principle bypass it. For real protection,
 * validate the key on a server (Vercel Function / VPS backend) instead.
 *
 * Customise the key without touching code by setting build-time env vars:
 *   VITE_KEY_SHA256=<sha256 hex of your 8-char key, uppercase, no hyphen>
 *   VITE_KEY_FNV=<fnv1a hex>            (only needed for plain-HTTP fallback)
 */

const DEFAULT_SHA256 =
  'db8611ec54654efd6e88985b47f841a9c9e209ab389d89a7d27d06d2015ef863'; // BLUEGGNX
const DEFAULT_FNV = '9fdfbbd5'; // BLUEGGNX

const EXPECTED_SHA256 = (
  import.meta.env?.VITE_KEY_SHA256 || DEFAULT_SHA256
).toLowerCase();
const EXPECTED_FNV = (import.meta.env?.VITE_KEY_FNV || DEFAULT_FNV).toLowerCase();

export const SESSION_FLAG = 'blue_gate_session';

/** "blue-ggnx " -> "BLUEGGNX" (letters/digits only, uppercase, max 8 used by UI). */
export function normalizeKey(value) {
  return String(value ?? '').replace(/[^a-z0-9]/gi, '').toUpperCase();
}

/** "bluegg" -> "BLUE-GG" — display format XXXX-XXXX. */
export function formatKey(value) {
  const n = normalizeKey(value).slice(0, 8);
  return n.length > 4 ? `${n.slice(0, 4)}-${n.slice(4)}` : n;
}

/** FNV-1a 32-bit — fallback hash for non-secure (plain HTTP) contexts. */
export function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

async function sha256Hex(text) {
  const buf = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** True when the entered key matches the configured key. */
export async function verifyKey(value) {
  const key = normalizeKey(value);
  if (key.length !== 8) return false;
  try {
    if (globalThis.crypto?.subtle) {
      return (await sha256Hex(key)) === EXPECTED_SHA256;
    }
  } catch { /* fall through to FNV below */ }
  return fnv1a(key) === EXPECTED_FNV;
}

/** Value stored in sessionStorage while unlocked (removed on Lock). */
export function sessionToken() {
  return EXPECTED_SHA256.slice(0, 16);
}

export function isUnlockedSession() {
  try {
    return sessionStorage.getItem(SESSION_FLAG) === sessionToken();
  } catch {
    return false;
  }
}

export function setUnlockedSession() {
  try { sessionStorage.setItem(SESSION_FLAG, sessionToken()); } catch { /* private mode */ }
}

export function clearUnlockedSession() {
  try { sessionStorage.removeItem(SESSION_FLAG); } catch { /* ignore */ }
}
