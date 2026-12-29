/**
 * Zero-dependency static server for the production build (dist/).
 * Use it on a VPS without Docker/Nginx:  npm run build && npm start
 * (or under PM2: pm2 start server.mjs). It never sees any token —
 * the browser talks directly to Discord's API.
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const port = Number(process.env.PORT) || 4173;
const host = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'geolocation=(), microphone=(), camera=(), payment=(), usb=()',
  // Note: no HSTS here — set it at your HTTPS reverse proxy / Vercel instead.
  // Sending HSTS over plain HTTP is ignored at best and harmful at worst.
};

async function tryFile(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile() ? filePath : null;
  } catch {
    return null;
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...SECURITY_HEADERS });
      return res.end(JSON.stringify({ ok: true }));
    }

    const safePath = normalize(url.pathname).replace(/^(\.\.[/\\])+/, '');
    let file = await tryFile(join(root, safePath));
    // SPA fallback: unknown paths serve index.html (assets 404 properly below).
    if (!file) {
      if (extname(safePath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
        return res.end('Not found');
      }
      file = join(root, 'index.html');
    }

    const ext = extname(file);
    const isHashedAsset = file.includes(`${join(root, 'assets')}${'/'}${''}`) || /\/assets\//.test(file);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': isHashedAsset
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600, must-revalidate',
      ...SECURITY_HEADERS,
    });
    res.end(await readFile(file));
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain', ...SECURITY_HEADERS });
    res.end('Internal server error. Did you run `npm run build` first?');
  }
});

server.listen(port, host, () => {
  console.log(`Tokencords listening on http://${host}:${port}`);
});
