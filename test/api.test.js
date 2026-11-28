import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { createApp } from '../lib/server.js';

let server, base;
const originalFetch = globalThis.fetch;
const profile = { mode: 'car', distance: 5, time: 'morning', children: false, purifier: false, flexible: false };

before(async () => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  globalThis.fetch = originalFetch;
  delete process.env.GEMINI_API_KEY;
  delete process.env.AI_RATE_LIMIT_CONFIRMED;
  await new Promise((resolve) => server.close(resolve));
});

test('serves the app with security headers and rejects unsupported methods', async () => {
  const page = await originalFetch(base);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin');
  assert.equal(page.headers.get('cross-origin-resource-policy'), 'same-origin');
  assert.match(await page.text(), /SaafDay/);
  const css = await originalFetch(`${base}/styles.css`);
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);
  const head = await originalFetch(`${base}/client.js`, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  assert.equal((await originalFetch(`${base}/missing-file.js`)).status, 404);
  assert.equal((await originalFetch(`${base}/%E0%A4%A`)).status, 400);
  const invalidMethod = await originalFetch(`${base}/api/air`, { method: 'POST' });
  assert.equal(invalidMethod.status, 405);
});

test('validates location and coordinate requests before calling upstream', async () => {
  for (const url of ['/api/locations?q=x', '/api/locations?q=%3Cscript%3E', '/api/air?lat=&lon=0',
    '/api/air?lat=91&lon=0', '/api/air?lat=0&lon=Infinity']) {
    assert.equal((await originalFetch(base + url)).status, 400, url);
  }
});

test('location and air APIs parse upstream data and handle outages', async () => {
  globalThis.fetch = async (url) => {
    if (String(url).includes('geocoding')) return Response.json({ results: [
      { name: 'Delhi', admin1: 'Delhi', country: 'India', latitude: 28.65, longitude: 77.23 },
      { name: 'Invalid', latitude: null, longitude: 0 }
    ] });
    return Response.json({
      timezone: 'Asia/Kolkata', current: { us_aqi: 160, pm2_5: 68, time: 1767225600 },
      hourly: { time: [1767229200, 1767232800], us_aqi: [140, null] }
    });
  };
  try {
    const city = await (await originalFetch(`${base}/api/locations?q=Delhi`)).json();
    assert.equal(city.locations.length, 1);
    assert.equal(city.locations[0].name, 'Delhi');
    const air = await (await originalFetch(`${base}/api/air?lat=28.65&lon=77.23`)).json();
    assert.equal(air.aqi, 160);
    assert.deepEqual(air.hours, [{ time: 1767229200, aqi: 140 }]);
    globalThis.fetch = async () => { throw new Error('offline'); };
    const failed = await originalFetch(`${base}/api/air?lat=28.65&lon=77.23`);
    assert.equal(failed.status, 502);
    assert.match((await failed.json()).error, /unavailable/);
  } finally { globalThis.fetch = originalFetch; }
});

test('AI is opt-in, validates inputs and only accepts a permutation of trusted actions', async () => {
  const request = (body, contentType = 'application/json') => originalFetch(`${base}/api/explain`, {
    method: 'POST', headers: { 'content-type': contentType }, body: JSON.stringify(body)
  });
  delete process.env.GEMINI_API_KEY;
  assert.equal((await request({ profile, aqi: 150 })).status, 503);
  process.env.GEMINI_API_KEY = 'test-key';
  assert.equal((await request({ profile, aqi: 150 })).status, 503);
  process.env.AI_RATE_LIMIT_CONFIRMED = '1';
  assert.equal((await request({ profile, aqi: 150 }, 'text/plain')).status, 415);
  assert.equal((await request({ profile: {}, aqi: 150 })).status, 400);
  globalThis.fetch = async () => Response.json({ candidates: [{ content: { parts: [{ text: '["home","outside","travel"]' }] } }] });
  try {
    const success = await request({ profile, aqi: 150 });
    assert.equal(success.status, 200);
    assert.deepEqual((await success.json()).order, ['home', 'outside', 'travel']);
    globalThis.fetch = async () => Response.json({ candidates: [{ content: { parts: [{ text: '["home","home","travel"]' }] } }] });
    const invalid = await request({ profile, aqi: 150 });
    assert.equal(invalid.status, 502);
    assert.match((await invalid.json()).error, /standard plan remains available/);
    globalThis.fetch = async () => Response.json({ candidates: [{ content: { parts: [{ text: 'not-json' }] } }] });
    assert.equal((await request({ profile, aqi: 150 })).status, 502);
    assert.equal((await request({ profile, aqi: 1001 })).status, 400);
    assert.equal((await request({ profile, aqi: -1 })).status, 400);

    const oversized = await originalFetch(`${base}/api/explain`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ profile, aqi: 150, pad: 'x'.repeat(9000) })
    });
    assert.equal(oversized.status, 400);

    process.env.GEMINI_MODEL = 'bad model!';
    assert.equal((await request({ profile, aqi: 150 })).status, 503);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GEMINI_API_KEY;
    delete process.env.AI_RATE_LIMIT_CONFIRMED;
    delete process.env.GEMINI_MODEL;
  }
});

test('enforces per-IP rate limiting on API routes', async () => {
  const limitedApp = createApp({ rateLimitOptions: { windowMs: 60_000, max: 1 } });
  await new Promise((resolve) => limitedApp.listen(0, '127.0.0.1', resolve));
  const limitedBase = `http://127.0.0.1:${limitedApp.address().port}`;
  try {
    const first = await originalFetch(`${limitedBase}/api/locations?q=x`);
    assert.equal(first.status, 400);
    const second = await originalFetch(`${limitedBase}/api/locations?q=x`);
    assert.equal(second.status, 429);
    assert.ok(Number(second.headers.get('retry-after')) >= 1);
  } finally {
    await new Promise((resolve) => limitedApp.close(resolve));
  }
});

test('blocks path traversal and does not treat object prototype keys as API routes', async () => {
  const rawGet = (path) => new Promise((resolve, reject) => {
    const { port } = server.address();
    httpRequest({ host: '127.0.0.1', port, path }, (res) => { res.resume(); resolve(res.statusCode); }).on('error', reject).end();
  });
  assert.equal(await rawGet('/..%2fpackage.json'), 403);
  assert.equal(await rawGet('/constructor'), 404);
  assert.equal(await rawGet('/js'), 404);
});

test('serves the browser modules the client imports', async () => {
  for (const path of ['/client.js', '/js/api.js', '/js/actionCards.js', '/js/results.js', '/lib/planner.js']) {
    const response = await originalFetch(base + path);
    assert.equal(response.status, 200, path);
    assert.match(response.headers.get('content-type'), /text\/javascript/);
  }
});
