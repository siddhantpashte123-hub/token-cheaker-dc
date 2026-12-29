/**
 * Client-side transport checks.
 *
 * Honest scope: these verify the API URL is HTTPS + a trusted Discord host
 * before any fetch. They cannot stop a compromised device/browser — no
 * client-side code can. Tokens are sent ONLY to Discord's official API.
 */

const ALLOWED_HOSTS = ['discord.com', 'discordapp.com'];

function isAllowedHost(hostname) {
  return ALLOWED_HOSTS.some(
    (d) => hostname === d || hostname.endsWith(`.${d}`),
  );
}

/** The API endpoint itself must always be HTTPS on a Discord host. */
export function enforceHTTPS(url) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS connections to the Discord API are allowed');
  }
  if (!isAllowedHost(parsed.hostname)) {
    throw new Error(`Untrusted host blocked: ${parsed.hostname}`);
  }
  return parsed;
}

/**
 * Warn (never hard-fail) when the app itself is not served over HTTPS.
 * Localhost dev and a fresh VPS on plain HTTP must still work — the old
 * version threw here and broke every non-HTTPS deployment. The API call
 * itself is always HTTPS (enforceHTTPS), so tokens stay encrypted in transit.
 */
export function warnIfInsecureContext() {
  if (typeof window === 'undefined') return true;
  const secure =
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';
  if (!secure && import.meta.env?.DEV) {
    console.warn(
      '⚠️ App is served over HTTP. API calls still use HTTPS to Discord, ' +
        'but put this behind HTTPS (Vercel is automatic; on a VPS use a ' +
        'reverse proxy + certificate) before checking sensitive tokens.',
    );
  }
  return secure;
}

/** Back-compat name used by the app; returns the environment check result. */
export function verifyEnvironmentSecurity() {
  const secure = warnIfInsecureContext();
  const checks = {
    https: secure,
    noLocalStorage:
      typeof localStorage === 'undefined' || localStorage.length === 0,
    noSessionStorage:
      typeof sessionStorage === 'undefined' || sessionStorage.length === 0,
  };
  if (import.meta.env?.DEV) console.log('🔒 Security check:', checks);
  return checks;
}
