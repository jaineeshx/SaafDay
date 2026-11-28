import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import air from '../api/air.js';
import locations from '../api/locations.js';
import explain from '../api/explain.js';
import { send } from './http.js';
import { createRateLimiter } from './rateLimit.js';

const root = fileURLToPath(new URL('../public', import.meta.url));
const routes = { '/api/air': air, '/api/locations': locations, '/api/explain': explain };
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const headers = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};

export function createApp({ rateLimitOptions } = {}) {
  const apiLimiter = createRateLimiter(rateLimitOptions || { windowMs: 60_000, max: 60 });
  const aiLimiter = createRateLimiter(rateLimitOptions || { windowMs: 60_000, max: 15 });

  return createServer(async (req, res) => {
    for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
    try {
      const path = new URL(req.url, 'http://localhost').pathname;
      if (routes[path]) {
        const clientIp = req.socket?.remoteAddress || 'unknown';
        const limiter = path === '/api/explain' ? aiLimiter : apiLimiter;
        const limit = limiter.check(`${clientIp}:${path}`);
        if (!limit.allowed) {
          return send(res, 429, { error: 'Too many requests. Please wait a moment and try again.' }, { 'Retry-After': String(limit.retryAfterSeconds) });
        }
        return await routes[path](req, res);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { Allow: 'GET, HEAD' }).end('Method not allowed');
        return;
      }
      let decodedPath;
      try {
        decodedPath = decodeURIComponent(path === '/' ? '/index.html' : path);
      } catch {
        res.writeHead(400).end('Bad request');
        return;
      }
      const file = resolve(root, `.${decodedPath}`);
      if (!file.startsWith(root + sep)) return res.writeHead(403).end('Forbidden');
      const body = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'EISDIR') return res.writeHead(404).end('Not found');
      console.error('Request failed:', error.message);
      if (!res.headersSent) res.writeHead(500);
      res.end('Internal server error');
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, () => console.log(`SaafDay listening on http://localhost:${port}`));
}

