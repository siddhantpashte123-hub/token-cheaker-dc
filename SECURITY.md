# Security notes (honest scope)

## What this app does with tokens

- Tokens live **only in browser memory** (React state). No `localStorage`,
  `sessionStorage`, cookies, IndexedDB, or server storage is used.
- The **only network destination** for a token is Discord's official API
  (`https://discord.com/api/v10/users/@me`), always over HTTPS, checked at
  runtime by `enforceHTTPS()` in `src/utils/security.js`.
- Tokens are **masked in the UI** (first 8 + last 4 chars), **excluded from
  copy/export**, and wiped from state after checking / on unmount.
- There is **no backend** in the Vercel/Docker deployment — `server.mjs`
  only serves static files and never receives a token.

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
