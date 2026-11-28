import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { securityHeaders } from '../../lib/securityHeaders.js';
import { startServer } from '../helpers/server.js';
import { profile } from '../helpers/fixtures.js';

const realFetch = globalThis.fetch;
/** @type {string} */
let base;

/** @type {() => Promise<void>} */
let close;

before(async () => {
  // Rate limiting has its own test below; keep it out of the way of functional checks.
  ({ base, close } = await startServer({ rateLimitOptions: { windowMs: 60_000, max: 1000 } }));
});
after(() => close());

/**
 * Routes upstream calls (anything not to the test server) to `respond`, for one test.
 * @param {import('node:test').TestContext} t
 * @param {(url: string, init?: RequestInit) => Response | Promise<Response>} respond
 */
function mockUpstream(t, respond) {
  t.mock.method(globalThis, 'fetch', (/** @type {string | URL} */ url, /** @type {RequestInit} */ init) =>
    String(url).startsWith(base) ? realFetch(url, init) : respond(String(url), init));
}

/** @param {unknown} body @param {Record<string, string>} [headers] */
const postExplain = (body, headers = {}) => fetch(`${base}/api/explain`, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body)
});

test('every response carries the security headers defined in vercel.json', async () => {
  const vercel = JSON.parse(readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
  assert.equal(Object.keys(securityHeaders).length, vercel.headers[0].headers.length);
  for (const path of ['/', '/api/air', '/missing.js']) {
    const response = await fetch(base + path);
    for (const [key, value] of Object.entries(securityHeaders)) {
      assert.equal(response.headers.get(key), value, `${key} on ${path}`);
    }
  }
  assert.match(securityHeaders['Content-Security-Policy'], /object-src 'none'.*require-trusted-types-for 'script'/);
  assert.match(securityHeaders['Strict-Transport-Security'], /max-age=\d+/);
});

test('API validates input before calling any upstream service', async (t) => {
  mockUpstream(t, () => { throw new Error('upstream must not be called'); });
  for (const url of ['/api/locations', '/api/locations?q=x', '/api/locations?q=%3Cscript%3E', '/api/air?lat=&lon=0',
    '/api/air?lat=91&lon=0', '/api/air?lat=0&lon=Infinity', '/api/air?lat=0']) {
    const response = await fetch(base + url);
    assert.equal(response.status, 400, url);
    assert.equal(typeof (await response.json()).error, 'string');
  }
  const wrongMethod = await fetch(`${base}/api/air`, { method: 'POST' });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'GET');
});

test('location search and air lookup return normalized, cacheable data', async (t) => {
  mockUpstream(t, (url) => url.includes('geocoding')
    ? Response.json({ results: [{ name: 'Delhi', admin1: 'Delhi', country: 'India', latitude: 28.65, longitude: 77.23 },
      { name: 'Invalid', latitude: null, longitude: 0 }] })
    : Response.json({ timezone: 'Asia/Kolkata', current: { us_aqi: 160, pm2_5: 68, time: 1767225600 },
      hourly: { time: [1767229200, 1767232800], us_aqi: [140, null] } }));
  const cities = await fetch(`${base}/api/locations?q=Delhi`);
  assert.equal(cities.headers.get('cache-control'), 'public, max-age=300');
  assert.deepEqual((await cities.json()).locations.map((/** @type {{ name: string }} */ c) => c.name), ['Delhi']);
  const air = await (await fetch(`${base}/api/air?lat=28.65&lon=77.23`)).json();
  assert.equal(air.aqi, 160);
  assert.equal(air.pm25, 68);
  assert.deepEqual(air.hours, [{ time: 1767229200, aqi: 140 }]);
});

test('upstream outages become a friendly 502 without leaking details', async (t) => {
  t.mock.method(console, 'error', () => {});
  mockUpstream(t, () => { throw new Error('ECONNREFUSED internal-host'); });
  for (const url of ['/api/air?lat=10.5&lon=10.5', '/api/locations?q=Lyon']) {
    const response = await fetch(base + url);
    assert.equal(response.status, 502);
    const { error } = await response.json();
    assert.match(error, /unavailable/);
    assert.doesNotMatch(error, /ECONNREFUSED/);
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
});

test('AI prioritization is opt-in and gated by configuration', async (t) => {
  t.after(() => { delete process.env.GEMINI_API_KEY; delete process.env.AI_RATE_LIMIT_CONFIRMED; });
  assert.equal((await postExplain({ profile, aqi: 150 })).status, 503);
  process.env.GEMINI_API_KEY = 'test-key';
  const unconfirmed = await postExplain({ profile, aqi: 150 });
  assert.equal(unconfirmed.status, 503);
  assert.match((await unconfirmed.json()).error, /rate limiting/);
});

test('AI endpoint validates the request and only returns a permutation of trusted actions', async (t) => {
  process.env.GEMINI_API_KEY = 'test-key';
  process.env.AI_RATE_LIMIT_CONFIRMED = '1';
  t.after(() => { delete process.env.GEMINI_API_KEY; delete process.env.AI_RATE_LIMIT_CONFIRMED; });
  t.mock.method(console, 'error', () => {});
  let reply = '["home","outside","travel"]';
  mockUpstream(t, () => Response.json({ candidates: [{ content: { parts: [{ text: reply }] } }] }));

  const ok = await postExplain({ profile, aqi: 150 });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { order: ['home', 'outside', 'travel'] });

  assert.equal((await postExplain({ profile, aqi: 150 }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await postExplain({ profile, aqi: 150 }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await postExplain({ profile, aqi: 150 }, { 'sec-fetch-site': 'same-origin' })).status, 200);
  for (const body of [{ profile: {}, aqi: 150 }, { profile, aqi: 1001 }, { profile, aqi: -1 }, { profile }, null, [1]]) {
    assert.equal((await postExplain(body)).status, 400, JSON.stringify(body));
  }
  const malformed = await fetch(`${base}/api/explain`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal(malformed.status, 400);
  assert.equal((await postExplain({ profile, aqi: 150, pad: 'x'.repeat(9000) })).status, 413);

  reply = '["home","home","travel"]';
  const invented = await postExplain({ profile, aqi: 150 });
  assert.equal(invented.status, 502);
  assert.match((await invented.json()).error, /standard plan remains available/);
  reply = 'not-json';
  assert.equal((await postExplain({ profile, aqi: 150 })).status, 502);

  process.env.GEMINI_MODEL = 'bad model!';
  t.after(() => { delete process.env.GEMINI_MODEL; });
  assert.equal((await postExplain({ profile, aqi: 150 })).status, 503);
});

test('rate limiting returns 429 with Retry-After per client and route', async (t) => {
  const limited = await startServer({ rateLimitOptions: { windowMs: 60_000, max: 1 } });
  t.after(limited.close);
  assert.equal((await fetch(`${limited.base}/api/locations?q=x`)).status, 400);
  const blocked = await fetch(`${limited.base}/api/locations?q=x`);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  assert.equal((await fetch(`${limited.base}/api/air?lat=x`)).status, 400, 'other routes have their own budget');
});
