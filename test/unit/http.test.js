import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { HttpError, UpstreamError } from '../../lib/errors.js';
import { fetchJson, isJsonRequest, queryParams, readJson, sendJson } from '../../lib/http.js';
import { json, mockFetch } from '../helpers/fetchMock.js';

/** @param {unknown[]} chunks */
const stream = (chunks) => /** @type {any} */ (Readable.from(chunks));

function fakeResponse() {
  return /** @type {any} */ ({
    headers: /** @type {Record<string, string>} */ ({}),
    /** @param {string} key @param {string} value */
    setHeader(key, value) { this.headers[key] = value; },
    /** @param {string} body */
    end(body) { this.body = body; }
  });
}

test('readJson parses streamed bodies split across chunks', async () => {
  assert.deepEqual(await readJson(stream([Buffer.from('{"a":'), Buffer.from('1}')])), { a: 1 });
  assert.deepEqual(await readJson(stream(['{"b":', '2}'])), { b: 2 });
  assert.deepEqual(await readJson(stream([Buffer.from('{"c":"é"}')])), { c: 'é' });
});

test('readJson enforces the byte limit with 413 and rejects malformed JSON with 400', async () => {
  await assert.rejects(readJson(stream([Buffer.alloc(6), Buffer.alloc(6)]), 10), { name: 'HttpError', status: 413 });
  await assert.rejects(readJson(stream(['é'.repeat(6)]), 10), { status: 413 }, 'limit counts bytes, not characters');
  await assert.rejects(readJson(stream(['not json'])), { status: 400 });
  await assert.rejects(readJson(stream([])), { status: 400 });
});

test('readJson accepts pre-parsed and string bodies (Vercel) and still limits them', async () => {
  assert.deepEqual(await readJson(/** @type {any} */ ({ body: { a: 1 } })), { a: 1 });
  assert.deepEqual(await readJson(/** @type {any} */ ({ body: '{"b":2}' })), { b: 2 });
  await assert.rejects(readJson(/** @type {any} */ ({ body: { pad: 'x'.repeat(50) } }), 10), { status: 413 });
  const throwingBody = Object.defineProperty({}, 'body', { get() { throw new SyntaxError('bad'); } });
  await assert.rejects(readJson(/** @type {any} */ (throwingBody)), HttpError);
});

test('fetchJson wraps network errors, HTTP errors and invalid JSON in UpstreamError', async (t) => {
  const replies = [
    () => { throw new TypeError('offline'); },
    () => json({}, 503),
    () => new Response('<html>', { status: 200 })
  ];
  let index = 0;
  mockFetch(t, () => replies[index++]());
  await assert.rejects(fetchJson('https://x.test'), (error) => error instanceof UpstreamError && error.cause instanceof TypeError);
  await assert.rejects(fetchJson('https://x.test'), /returned 503/);
  await assert.rejects(fetchJson('https://x.test'), /invalid JSON/);
});

test('fetchJson passes a timeout signal and request options through', async (t) => {
  const calls = mockFetch(t, () => json({ ok: true }));
  assert.deepEqual(await fetchJson('https://x.test', { method: 'POST' }), { ok: true });
  assert.equal(calls[0].init?.method, 'POST');
  assert.ok(calls[0].init?.signal instanceof AbortSignal);
});

test('sendJson defaults to no-store and allows header overrides', () => {
  const res = fakeResponse();
  sendJson(res, 201, { ok: true }, { 'Cache-Control': 'public, max-age=5' });
  assert.equal(res.statusCode, 201);
  assert.equal(res.headers['Cache-Control'], 'public, max-age=5');
  assert.equal(res.headers['Content-Type'], 'application/json; charset=utf-8');
  assert.equal(res.body, '{"ok":true}');
  const plain = fakeResponse();
  sendJson(plain, 200, {});
  assert.equal(plain.headers['Cache-Control'], 'no-store');
});

test('isJsonRequest and queryParams parse request metadata', () => {
  const req = (/** @type {Record<string, string>} */ headers) => /** @type {any} */ ({ headers });
  assert.equal(isJsonRequest(req({ 'content-type': 'application/json; charset=utf-8' })), true);
  assert.equal(isJsonRequest(req({ 'content-type': 'APPLICATION/JSON' })), true);
  assert.equal(isJsonRequest(req({ 'content-type': 'application/jsonp' })), false);
  assert.equal(isJsonRequest(req({})), false);
  assert.equal(queryParams(/** @type {any} */ ({ url: '/x?q=a%20b' })).get('q'), 'a b');
  assert.equal(queryParams(/** @type {any} */ ({})).get('q'), null);
});
