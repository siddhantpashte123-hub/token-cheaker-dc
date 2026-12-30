# Security notes (honest scope)

## What this app does with tokens

- Tokens live **only in browser memory** (React state). No `localStorage`,
  `sessionStorage`, cookies, IndexedDB, or server storage is used.
- The **only network destination** for a token is Discord's official API
  (`https://discord.com/api/v10/users/@me`), always over HTTPS, checked at
  runtime by `enforceHTTPS()` in `src/utils/security.js`.
- **Profile tab** additionally calls `PATCH /users/@me` (display name) and
  `PATCH /users/@me/settings` (custom status, presence) — still browser →
  Discord only, still HTTPS-only, one account at a time. These writes change
  the real account behind the token, so the tool is meant for tokens you own.
  The token is held in memory between Load and Apply and wiped on tab
  switch, Lock, or Forget token.
- Tokens are **masked in the UI** (first 8 + last 4 chars), **excluded from
  copy/export**, and wiped from state after checking / on unmount.
- There is **no backend** in the Vercel/Docker deployment — `server.mjs`
  only serves static files and never receives a token.

## Access-key gate (premium lock screen)

- Opening the app shows a key gate: an 8-character key (`XXXX-XXXX`) plus a
  slide-to-enter slider. The key itself is **never in the bundle** — only
  its SHA-256 hash (HTTPS/localhost) or FNV-1a hash (plain-HTTP fallback)
  in `src/utils/access.js`. Unlock lasts for the browser session only
  (`sessionStorage`), and the header **Lock** button re-locks instantly.
- Change the key for your own deployment without editing code: set the
  build-time env vars `VITE_KEY_SHA256` (and `VITE_KEY_FNV` for HTTP) to the
  hashes of your new 8-character key, e.g.
  `printf 'YOURKEY8' | sha256sum`.
- **Limitation:** this is a static site, so the gate is a UI lock, not
  server-grade authentication — a determined user can bypass client-side
  checks. For hard protection, validate the key on a server (Vercel
  Function or a VPS backend) before serving the app.

## What this app cannot do

- Client-side code cannot protect tokens from a compromised device, a
  malicious browser extension, or a user who opens DevTools. JavaScript
  strings also cannot be forcibly zeroed; we drop references and clear
  state, but the GC decides when memory is actually reclaimed.
- Therefore: **only run this on devices you trust**, and only check tokens
  you own or are authorised to test.

## Deployment hardening

- **Vercel**: HTTPS is automatic; `vercel.json` adds CSP + framing/referrer
  headers. HSTS is handled by Vercel's edge.
- **VPS (Docker/PM2)**: the container serves plain HTTP on the chosen port.
  Put it behind an HTTPS reverse proxy (Caddy is the easiest: one line +
  automatic certificates) and add HSTS there. Do not send HSTS over HTTP.
- CSP allows connections only to Discord API hosts and images only from
  Discord's CDN, which limits exfiltration if a bug/XSS ever appeared.

## Reporting

Open a GitHub issue. Do **not** include real tokens in any report — use
masked/fake examples only.
