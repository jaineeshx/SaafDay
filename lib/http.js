export function send(res, status, data, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
  res.end(JSON.stringify(data));
}

export function method(req, res, allowed) {
  if (req.method === allowed) return true;
  send(res, 405, { error: 'Method not allowed.' }, { Allow: allowed });
  return false;
}

export async function fetchJson(url, options = {}) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Upstream service returned ${response.status}`);
  return response.json();
}

export async function readJson(req, limit = 8192) {
  if (req.body !== undefined) {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    if (Buffer.byteLength(raw) > limit) throw new Error('Request too large');
    return typeof req.body === 'string' ? JSON.parse(raw) : req.body;
  }
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (Buffer.byteLength(raw) > limit) throw new Error('Request too large');
  }
  return JSON.parse(raw);
}
