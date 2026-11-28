/** @import { IncomingMessage, ServerResponse } from 'node:http' */
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import air from '../api/air.js';
import explain from '../api/explain.js';
import locations from '../api/locations.js';
import { RATE_LIMITS } from './config.js';
import { sendJson } from './http.js';
import { createRateLimiter } from './rateLimit.js';
import { securityHeaders } from './securityHeaders.js';
import { serveStatic } from './static.js';

/** The same handlers Vercel deploys as serverless functions from `api/`. */
const routes = Object.freeze({ '/api/air': air, '/api/locations': locations, '/api/explain': explain });

/**
 * Local/Node server: security headers, per-IP rate limiting for `/api/*`, static files otherwise.
 * @param {{ rateLimitOptions?: { windowMs: number, max: number } }} [options] Overrides both
 *   limiters (used by tests).
 */
export function createApp({ rateLimitOptions } = {}) {
  const dataLimiter = createRateLimiter(rateLimitOptions ?? RATE_LIMITS.data);
  const aiLimiter = createRateLimiter(rateLimitOptions ?? RATE_LIMITS.ai);

  /**
   * @param {IncomingMessage} req
   * @param {ServerResponse} res
   * @param {keyof typeof routes} pathname
   */
  async function handleApi(req, res, pathname) {
    const limiter = pathname === '/api/explain' ? aiLimiter : dataLimiter;
    const limit = limiter.check(`${req.socket.remoteAddress ?? 'unknown'}:${pathname}`);
    if (!limit.allowed) {
      sendJson(res, 429, { error: 'Too many requests. Please wait a moment and try again.' }, {
        'Retry-After': String(limit.retryAfterSeconds)
      });
      return;
    }
    await routes[pathname](req, res);
  }

  const server = createServer(async (req, res) => {
    for (const [key, value] of Object.entries(securityHeaders)) res.setHeader(key, value);
    try {
      const { pathname } = new URL(req.url ?? '/', 'http://localhost');
      if (Object.hasOwn(routes, pathname)) {
        await handleApi(req, res, /** @type {keyof typeof routes} */ (pathname));
      } else {
        await serveStatic(req, res, pathname);
      }
    } catch (error) {
      console.error('Request failed:', error);
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal server error');
    }
  });
  // Bound slow clients so they cannot hold connections open (slowloris).
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  createApp().listen(port, () => console.log(`SaafDay listening on http://localhost:${port}`));
}
