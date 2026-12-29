import { enforceHTTPS, warnIfInsecureContext } from './security.js';
import { formatAccount } from './tokens.js';

const DISCORD_API = 'https://discord.com/api/v10';
const TIMEOUT_MS = 15000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchWithTimeout(url, token, signal) {
  enforceHTTPS(url);
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  // Combine caller cancellation (Stop button) with our timeout.
  const onAbort = () => timeout.abort();
  signal?.addEventListener?.('abort', onAbort, { once: true });
  try {
    return await fetch(url, {
      headers: { Authorization: token },
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      signal: timeout.signal,
    });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onAbort);
  }
}

/**
 * Validate one token against Discord.
 * Returns one of:
 *   { ok: true,  account }                       — valid token
 *   { ok: false, kind: 'invalid', status }       — Discord rejected it (401/403…)
 *   { ok: false, kind: 'rate-limited', status }  — 429 even after one retry
 *   { ok: false, kind: 'error', error }          — network/timeout/aborted
 * Never logs the token.
 */
export async function checkToken(token, signal) {
  warnIfInsecureContext();
  try {
    let res = await fetchWithTimeout(`${DISCORD_API}/users/@me`, token, signal);

    if (res.status === 429) {
      let retryAfter = 1;
      try {
        const body = await res.clone().json();
        retryAfter = Number(body.retry_after) || 1;
      } catch { /* keep default */ }
      await sleep(Math.min(Math.max(retryAfter, 0.5), 10) * 1000);
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      res = await fetchWithTimeout(`${DISCORD_API}/users/@me`, token, signal);
      if (res.status === 429) return { ok: false, kind: 'rate-limited', status: 429 };
    }

    if (!res.ok) return { ok: false, kind: 'invalid', status: res.status };

    const data = await res.json();
    if (!data?.username) return { ok: false, kind: 'invalid', status: res.status };

    // Phone-lock probe (best-effort): 200 = library accessible, 403 = locked,
    // anything else = unknown. Never shown as a guessed "locked".
    let phoneLocked = null;
    try {
      const lib = await fetchWithTimeout(
        `${DISCORD_API}/users/@me/library`, token, signal,
      );
      if (lib.status === 200) phoneLocked = false;
      else if (lib.status === 403) phoneLocked = true;
    } catch { /* optional check — ignore */ }

    return { ok: true, account: formatAccount(data, phoneLocked) };
  } catch (e) {
    if (e?.name === 'AbortError') return { ok: false, kind: 'aborted', error: 'Stopped' };
    return { ok: false, kind: 'error', error: String(e?.message || e) };
  }
}
