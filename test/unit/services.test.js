import test from 'node:test';
import assert from 'node:assert/strict';
import { UpstreamError } from '../../lib/errors.js';
import { createAirQualityClient } from '../../lib/services/airQuality.js';
import { isPermutation, rankActions } from '../../lib/services/gemini.js';
import { createGeocoder } from '../../lib/services/geocoding.js';
import { json, mockFetch } from '../helpers/fetchMock.js';

const validAir = { timezone: 'UTC', current: { us_aqi: 42, pm2_5: 7.5, time: 100 }, hourly: { time: [1], us_aqi: [10] } };

test('air client normalizes the reading and drops invalid hours', async (t) => {
  const calls = mockFetch(t, () => json({
    timezone: 'UTC', current: { us_aqi: 42, time: 100 },
    hourly: { time: [1, 2, 3, 'x'], us_aqi: [10, -5, null, 7] }
  }));
  const air = await createAirQualityClient()({ latitude: 1.5, longitude: -2 });
  assert.deepEqual(air, { aqi: 42, pm25: null, time: 100, timezone: 'UTC', hours: [{ time: 1, aqi: 10 }] });
  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get('latitude'), '1.5');
  assert.equal(url.searchParams.get('longitude'), '-2');
  assert.equal(url.searchParams.get('timezone'), 'auto');
});

test('air client rejects malformed upstream payloads as UpstreamError', async (t) => {
  const bodies = [{}, null, { ...validAir, current: { us_aqi: -1, time: 1 } }, { ...validAir, current: { us_aqi: 1 } },
    { ...validAir, hourly: { time: [] } }, { ...validAir, timezone: undefined }];
  let index = 0;
  mockFetch(t, () => json(bodies[index++]));
  const client = createAirQualityClient();
  for (const body of bodies) {
    await assert.rejects(client({ latitude: 0, longitude: 0 }), UpstreamError, JSON.stringify(body));
  }
});

test('air client caches successful lookups per coordinate and coalesces concurrent calls', async (t) => {
  const calls = mockFetch(t, () => json(validAir));
  const client = createAirQualityClient();
  const [a, b] = await Promise.all([client({ latitude: 1, longitude: 2 }), client({ latitude: 1, longitude: 2 })]);
  await client({ latitude: 1, longitude: 2 });
  assert.equal(calls.length, 1);
  assert.equal(a, b);
  await client({ latitude: 3, longitude: 2 });
  assert.equal(calls.length, 2);
});

test('air client does not cache failures', async (t) => {
  let fail = true;
  const calls = mockFetch(t, () => (fail ? json({}, 500) : json(validAir)));
  const client = createAirQualityClient();
  await assert.rejects(client({ latitude: 0, longitude: 0 }), /returned 500/);
  fail = false;
  assert.equal((await client({ latitude: 0, longitude: 0 })).aqi, 42);
  assert.equal(calls.length, 2);
});

test('geocoder normalizes optional fields, drops malformed cities and handles no results', async (t) => {
  const responses = [
    { results: [{ name: 'Paris', admin1: 7, latitude: 48.8, longitude: 2.3 }, { name: 'Bad', latitude: null }, null] },
    {},
    { results: 'bad' }
  ];
  let index = 0;
  const calls = mockFetch(t, () => json(responses[index++]));
  const search = createGeocoder();
  assert.deepEqual(await search('Paris'), [{ name: 'Paris', region: '', country: '', latitude: 48.8, longitude: 2.3 }]);
  assert.equal(new URL(calls[0].url).searchParams.get('name'), 'Paris');
  assert.deepEqual(await search('Nowhere'), []);
  await assert.rejects(search('Lyon'), UpstreamError);
});

test('geocoder caches case-insensitively', async (t) => {
  const calls = mockFetch(t, () => json({ results: [] }));
  const search = createGeocoder();
  await search('Paris');
  await search('PARIS');
  assert.equal(calls.length, 1);
});

test('isPermutation accepts only each trusted ID exactly once', () => {
  const ids = ['a', 'b', 'c'];
  assert.equal(isPermutation(['c', 'a', 'b'], ids), true);
  for (const bad of [[], ['a', 'b'], ['a', 'a', 'b'], ['a', 'b', 'x'], ['a', 'b', 1], ['a', 'b', 'c', 'a'], 'abc', null]) {
    assert.equal(isPermutation(bad, ids), false, JSON.stringify(bad));
  }
});

/** @type {import('../../shared/types.js').Action[]} */
const actions = /** @type {any} */ ([{ id: 'outside', category: 'X', title: 'A' }, { id: 'home', category: 'Y', title: 'B' }]);
/** @param {string} text */
const modelReply = (text) => json({ candidates: [{ content: { parts: [{ text }] } }] });

test('rankActions sends the key only in a header and returns the validated order', async (t) => {
  const calls = mockFetch(t, () => modelReply('["home","outside"]'));
  const order = await rankActions({ apiKey: 'secret', model: 'm', actions, context: { aqi: 1 } });
  assert.deepEqual(order, ['home', 'outside']);
  assert.doesNotMatch(calls[0].url, /secret/);
  assert.match(calls[0].url, /models\/m:generateContent$/);
  assert.equal(/** @type {Record<string, string>} */ (calls[0].init?.headers)['x-goog-api-key'], 'secret');
  const prompt = JSON.parse(String(calls[0].init?.body)).contents[0].parts[0].text;
  assert.match(prompt, /"id":"outside"/);
  assert.doesNotMatch(prompt, /description/, 'only ids, categories and titles are shared');
});

test('rankActions rejects missing, non-JSON and non-permutation replies', async (t) => {
  const replies = [json({ candidates: [] }), modelReply('not-json'), modelReply('["home","home"]'), modelReply('{"a":1}')];
  let index = 0;
  mockFetch(t, () => replies[index++]);
  for (let i = 0; i < replies.length; i++) {
    await assert.rejects(rankActions({ apiKey: 'k', model: 'm', actions, context: {} }), UpstreamError);
  }
});
