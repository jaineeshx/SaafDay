import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { startServer } from '../helpers/server.js';

/** @type {string} */
let base;
/** @type {number} */
let port;

/** @type {() => Promise<void>} */
let close;

before(async () => {
  ({ base, port, close } = await startServer());
});
after(() => close());

/** Sends a raw path, bypassing URL normalization done by fetch. @param {string} path */
const rawGet = (path) => new Promise((resolve, reject) => {
  request({ host: '127.0.0.1', port, path }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
});

test('serves the page, styles and every browser module with the right content type', async () => {
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type') ?? '', /text\/html/);
  assert.match(await page.text(), /<title>SaafDay/);
  assert.match((await fetch(`${base}/styles.css`)).headers.get('content-type') ?? '', /text\/css/);
  for (const path of ['/client.js', '/js/actionCards.js', '/shared/actions.js', '/shared/types.js']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type') ?? '', /text\/javascript/, path);
  }
});

test('HEAD returns headers without a body; other methods are rejected', async () => {
  const head = await fetch(`${base}/client.js`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.ok(Number(head.headers.get('content-length')) > 0);
  assert.equal(await head.text(), '');
  const post = await fetch(`${base}/index.html`, { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
});

test('blocks traversal, malformed URIs, unknown file types and prototype-key routes', async () => {
  assert.equal(await rawGet('/..%2fpackage.json'), 403);
  assert.equal(await rawGet('/shared/..%2f..%2fpackage.json'), 403);
  assert.equal(await rawGet('/%E0%A4%A'), 400);
  assert.equal(await rawGet('/missing-file.js'), 404);
  assert.equal(await rawGet('/js'), 404);
  assert.equal(await rawGet('/favicon.ico'), 404);
  assert.equal(await rawGet('/.gitignore'), 404);
  assert.equal(await rawGet('/constructor'), 404);
  assert.equal(await rawGet('/api/__proto__'), 404);
});
