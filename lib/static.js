/** @import { IncomingMessage, ServerResponse } from 'node:http' */
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Only these file types are served; anything else (dotfiles, source maps, etc.) is a 404. */
const CONTENT_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml'
});

/** URL prefix → directory. `/shared/` mirrors the copy that `npm run build` makes for Vercel. */
const MOUNTS = [
  { prefix: '/shared/', dir: fileURLToPath(new URL('../shared', import.meta.url)) },
  { prefix: '/', dir: fileURLToPath(new URL('../public', import.meta.url)) }
];

/**
 * @param {ServerResponse} res
 * @param {number} status
 * @param {string} message
 * @param {Record<string, string>} [headers]
 */
function sendText(res, status, message, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers }).end(message);
}

/**
 * Maps a URL path to a file inside a mount, or null if it escapes the mount.
 * @param {string} pathname Decoded URL path.
 */
function resolveFile(pathname) {
  const mount = MOUNTS.find(({ prefix }) => pathname.startsWith(prefix));
  if (!mount) return null;
  const file = resolve(mount.dir, `.${pathname.slice(mount.prefix.length - 1)}`);
  return file.startsWith(mount.dir + sep) ? file : null;
}

/** @param {NodeJS.ErrnoException} error */
const isMissing = (error) => error.code === 'ENOENT' || error.code === 'EISDIR';

/**
 * Serves a static file with traversal, malformed-URI and file-type protection.
 * @param {IncomingMessage} req
 * @param {ServerResponse} res
 * @param {string} pathname Raw URL path.
 */
export async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
    return;
  }
  let decoded;
  try {
    decoded = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }
  const file = resolveFile(decoded);
  if (!file) {
    sendText(res, 403, 'Forbidden');
    return;
  }
  const type = CONTENT_TYPES[/** @type {keyof typeof CONTENT_TYPES} */ (extname(file))];
  if (!type) {
    sendText(res, 404, 'Not found');
    return;
  }
  let body;
  try {
    body = await readFile(file);
  } catch (error) {
    if (!isMissing(/** @type {NodeJS.ErrnoException} */ (error))) throw error;
    sendText(res, 404, 'Not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
}
