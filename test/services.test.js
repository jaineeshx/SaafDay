import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAirQuality } from '../lib/services/airQuality.js';
import { isPermutation, isValidModelName, rankActions } from '../lib/services/gemini.js';
import { searchLocations } from '../lib/services/geocoding.js';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const mockFetch = (body, status = 200) => {
  const calls = [];
  globalThis.fetch = async (url, options) => { calls.push({ url: String(url), options }); return Response.json(body, { status }); };
  return calls;
};

test('fetchAirQuality drops invalid hours and tolerates a missing PM2.5 value', async () => {
  const calls = mockFetch({
    timezone: 'UTC', current: { us_aqi: 42, time: 100 },
    hourly: { time: [1, 2, 3, 'x'], us_aqi: [10, -5, null, 7] }
  });
  const air = await fetchAirQuality({ latitude: 1.5, longitude: -2 });
  assert.deepEqual(air, { aqi: 42, pm25: null, time: 100, timezone: 'UTC', hours: [{ time: 1, aqi: 10 }] });
  assert.match(calls[0].url, /latitude=1\.5&longitude=-2/);
});

test('fetchAirQuality rejects malformed upstream payloads', async () => {
  for (const body of [{}, { current: { us_aqi: -1, time: 1 }, hourly: { time: [], us_aqi: [] }, timezone: 'UTC' },
    { current: { us_aqi: 1, time: 1 }, hourly: { time: [] }, timezone: 'UTC' },
    { current: { us_aqi: 1, time: 1 }, hourly: { time: [], us_aqi: [] } }]) {
    mockFetch(body);
    await assert.rejects(fetchAirQuality({ latitude: 0, longitude: 0 }), /Invalid air-quality response/);
  }
});

test('upstream HTTP errors surface as rejections', async () => {
  mockFetch({}, 500);
  await assert.rejects(fetchAirQuality({ latitude: 0, longitude: 0 }), /returned 500/);
});

test('searchLocations normalizes optional fields and handles empty results', async () => {
  mockFetch({ results: [{ name: 'Paris', admin1: 7, latitude: 48.8, longitude: 2.3 }] });
  assert.deepEqual(await searchLocations('Paris'), [{ name: 'Paris', region: '', country: '', latitude: 48.8, longitude: 2.3 }]);
  mockFetch({});
  assert.deepEqual(await searchLocations('Nowhere'), []);
  mockFetch({ results: 'bad' });
  await assert.rejects(searchLocations('Paris'), /Invalid location response/);
});

test('isPermutation accepts only each trusted ID exactly once', () => {
  const ids = ['a', 'b', 'c'];
  assert.equal(isPermutation(['c', 'a', 'b'], ids), true);
  for (const bad of [['a', 'b'], ['a', 'a', 'b'], ['a', 'b', 'x'], ['a', 'b', 1], 'abc', null]) {
    assert.equal(isPermutation(bad, ids), false);
  }
});

test('isValidModelName blocks path and query injection', () => {
  assert.equal(isValidModelName('gemini-2.5-flash'), true);
  for (const bad of ['', 'a/b', 'a?b=1', 'bad model', 'x'.repeat(81)]) assert.equal(isValidModelName(bad), false);
});

test('rankActions sends the key in a header, not the URL, and returns the validated order', async () => {
  const calls = mockFetch({ candidates: [{ content: { parts: [{ text: '["b","a"]' }] } }] });
  const actions = [{ id: 'a', category: 'X', title: 'A' }, { id: 'b', category: 'Y', title: 'B' }];
  const order = await rankActions({ apiKey: 'secret', model: 'm', actions, context: {} });
  assert.deepEqual(order, ['b', 'a']);
  assert.doesNotMatch(calls[0].url, /secret/);
  assert.equal(calls[0].options.headers['x-goog-api-key'], 'secret');
  mockFetch({ candidates: [] });
  await assert.rejects(rankActions({ apiKey: 'k', model: 'm', actions, context: {} }));
});
