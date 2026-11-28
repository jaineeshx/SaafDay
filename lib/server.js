import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import air from '../api/air.js';
import explain from '../api/explain.js';
import locations from '../api/locations.js';
import { send } from './http.js';
import { createRateLimiter } from './rateLimit.js';
import { securityHeaders } from './securityHeaders.js';
import { serveStatic } from './static.js';

const routes = { '/api/air': air, '/api/locations': locations, '/api/explain': explain };
const DATA_LIMIT = { windowMs: 60_000, max: 60 };
const AI_LIMIT = { windowMs: 60_000, max: 15 };

export function createApp({ rateLimitOptions } = {}) {
  const dataLimiter = createRateLimiter(rateLimitOptions || DATA_LIMIT);
  const aiLimiter = createRateLimiter(rateLimitOptions || AI_LIMIT);

  async function handleApi(req, res, pathname) {
    const limiter = pathname === '/api/explain' ? aiLimiter : dataLimiter;
    const limit = limiter.check(`${req.socket?.remoteAddress || 'unknown'}:${pathname}`);
    if (!limit.allowed) {
      return send(res, 429, { error: 'Too many requests. Please wait a moment and try again.' },
        { 'Retry-After': String(limit.retryAfterSeconds) });
    }
    return routes[pathname](req, res);
  }

  return createServer(async (req, res) => {
    for (const [key, value] of Object.entries(securityHeaders)) res.setHeader(key, value);
    try {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (Object.hasOwn(routes, pathname)) return await handleApi(req, res, pathname);
      await serveStatic(req, res, pathname);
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
