import test from 'node:test';
import assert from 'node:assert/strict';
import { HttpError, UpstreamError } from '../../lib/errors.js';
import { createRoute } from '../../lib/route.js';

function fakeResponse() {
  return /** @type {any} */ ({
    statusCode: 0,
    headers: /** @type {Record<string, string>} */ ({}),
    /** @param {string} key @param {string} value */
    setHeader(key, value) { this.headers[key] = value; },
    /** @param {string} body */
    end(body) { this.body = JSON.parse(body); }
  });
}

/**
 * @param {() => Promise<import('../../lib/route.js').RouteResult>} handle
 * @param {string} [method]
 */
async function call(handle, method = 'GET') {
  const route = createRoute({ method: 'GET', name: 'test', unavailableMessage: 'Service down.', handle });
  const res = fakeResponse();
  await route(/** @type {any} */ ({ method }), res);
  return res;
}

test('returns the handler body with optional public caching', async () => {
  const cached = await call(async () => ({ body: { ok: 1 }, cacheSeconds: 60 }));
  assert.equal(cached.statusCode, 200);
  assert.deepEqual(cached.body, { ok: 1 });
  assert.equal(cached.headers['Cache-Control'], 'public, max-age=60');
  assert.equal((await call(async () => ({ body: {} }))).headers['Cache-Control'], 'no-store');
});

test('rejects other methods with 405 and an Allow header without calling the handler', async () => {
  let called = false;
  const res = await call(async () => { called = true; return { body: {} }; }, 'DELETE');
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, 'GET');
  assert.equal(called, false);
});

test('maps HttpError to its status, message and headers', async () => {
  const res = await call(async () => { throw new HttpError(429, 'Slow down.', { 'Retry-After': '3' }); });
  assert.equal(res.statusCode, 429);
  assert.deepEqual(res.body, { error: 'Slow down.' });
  assert.equal(res.headers['Retry-After'], '3');
});

test('maps upstream failures to 502 and unexpected errors to a generic 500 without leaking details', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const upstream = await call(async () => { throw new UpstreamError('secret upstream detail'); });
  assert.equal(upstream.statusCode, 502);
  assert.deepEqual(upstream.body, { error: 'Service down.' });
  const unexpected = await call(async () => { throw new TypeError('internal stack detail'); });
  assert.equal(unexpected.statusCode, 500);
  assert.doesNotMatch(JSON.stringify(unexpected.body), /internal stack detail/);
  assert.equal(logged.mock.callCount(), 2, 'both failures are logged server-side');
});
