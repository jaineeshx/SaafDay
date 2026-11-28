const UPSTREAM_TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 8192;

export function send(res, status, data, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
  res.end(JSON.stringify(data));
}

/** Sends 405 and returns false unless the request uses the allowed method. */
export function method(req, res, allowed) {
  if (req.method === allowed) return true;
  send(res, 405, { error: 'Method not allowed.' }, { Allow: allowed });
  return false;
}

export function queryParams(req) {
  return new URL(req.url, 'http://localhost').searchParams;
}

export function isJsonRequest(req) {
  return /^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '');
}

export async function fetchJson(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Upstream service returned ${response.status}`);
  return response.json();
}

/** Reads a JSON body, rejecting anything over `limit` bytes. Supports pre-parsed bodies (Vercel). */
export async function readJson(req, limit = MAX_BODY_BYTES) {
  let raw;
  if (req.body !== undefined) {
    raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > limit) throw new Error('Request too large');
  } else {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      const buffer = Buffer.from(chunk);
      size += buffer.length;
      if (size > limit) throw new Error('Request too large');
      chunks.push(buffer);
    }
    raw = Buffer.concat(chunks).toString('utf8');
  }
  return JSON.parse(raw);
}
