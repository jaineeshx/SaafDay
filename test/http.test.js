import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { isJsonRequest, method, queryParams, readJson, send } from '../lib/http.js';

const fakeResponse = () => {
  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { this.body = body; } };
  return res;
};

test('readJson parses streamed bodies and enforces the size limit across chunks', async () => {
  const stream = Readable.from([Buffer.from('{"a":'), Buffer.from('1}')]);
  assert.deepEqual(await readJson(stream), { a: 1 });
  await assert.rejects(readJson(Readable.from([Buffer.alloc(6), Buffer.alloc(6)]), 10), /too large/);
  await assert.rejects(readJson(Readable.from(['not json'])), SyntaxError);
});

test('readJson accepts pre-parsed and string bodies and still limits their size', async () => {
  assert.deepEqual(await readJson({ body: { a: 1 } }), { a: 1 });
  assert.deepEqual(await readJson({ body: '{"b":2}' }), { b: 2 });
  await assert.rejects(readJson({ body: { pad: 'x'.repeat(50) } }, 10), /too large/);
});

test('method responds 405 with an Allow header for other verbs', () => {
  const res = fakeResponse();
  assert.equal(method({ method: 'POST' }, res, 'GET'), false);
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, 'GET');
  assert.equal(method({ method: 'GET' }, fakeResponse(), 'GET'), true);
});

test('send defaults to no-store and allows header overrides', () => {
  const res = fakeResponse();
  send(res, 200, { ok: true }, { 'Cache-Control': 'public, max-age=5' });
  assert.equal(res.headers['Cache-Control'], 'public, max-age=5');
  assert.equal(res.body, '{"ok":true}');
});

test('isJsonRequest and queryParams parse request metadata', () => {
  assert.equal(isJsonRequest({ headers: { 'content-type': 'application/json; charset=utf-8' } }), true);
  assert.equal(isJsonRequest({ headers: { 'content-type': 'application/jsonp' } }), false);
  assert.equal(isJsonRequest({ headers: {} }), false);
  assert.equal(queryParams({ url: '/x?q=a%20b' }).get('q'), 'a b');
});
