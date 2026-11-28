import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { cityLabel, validCity } from '../public/js/city.js';
import { clearSaved, loadSaved, saveProfile, STORAGE_KEY } from '../public/js/storage.js';
import { freshnessMessage, isCompleteAir } from '../public/js/results.js';

const city = { name: 'Delhi', region: 'Delhi', country: 'India', latitude: 28.6, longitude: 77.2 };
const profile = { mode: 'walk', distance: 3, time: 'evening', children: false, purifier: true, flexible: true };
const memoryStorage = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
};

test('cityLabel de-duplicates repeated parts and skips empty ones', () => {
  assert.equal(cityLabel(city), 'Delhi, India');
  assert.equal(cityLabel({ ...city, region: '', country: '' }), 'Delhi');
});

test('validCity rejects malformed or out-of-range cities', () => {
  assert.equal(validCity(city), true);
  for (const bad of [null, {}, { ...city, latitude: 91 }, { ...city, longitude: '1' }, { ...city, name: 'x'.repeat(101) }, { ...city, region: null }]) {
    assert.equal(validCity(bad), false);
  }
});

test('saved preferences round-trip and invalid or missing data is ignored', () => {
  const storage = memoryStorage();
  assert.equal(loadSaved(storage), null);
  saveProfile(profile, city, storage);
  assert.deepEqual(loadSaved(storage), { profile, city });
  storage.setItem(STORAGE_KEY, JSON.stringify({ profile: { ...profile, mode: 'plane' }, city }));
  assert.equal(loadSaved(storage), null);
  storage.setItem(STORAGE_KEY, '{broken');
  assert.throws(() => loadSaved(storage), SyntaxError);
  clearSaved(storage);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('isCompleteAir and freshnessMessage guard incomplete or stale readings', () => {
  const now = Date.UTC(2026, 0, 1, 12);
  const air = { aqi: 50, time: now / 1000, timezone: 'UTC', hours: [] };
  assert.equal(isCompleteAir(air), true);
  for (const bad of [{ ...air, aqi: -1 }, { ...air, time: NaN }, { ...air, timezone: 1 }, { ...air, hours: null }]) {
    assert.equal(isCompleteAir(bad), false);
  }
  assert.match(freshnessMessage(air, now + 60_000), /plan is ready/);
  assert.match(freshnessMessage(air, now + 4 * 3600_000), /more than 3 hours old/);
});

test('the browser planner copy matches the server planner', async () => {
  const [server, browser] = await Promise.all(['../lib/planner.js', '../public/lib/planner.js']
    .map((path) => readFile(new URL(path, import.meta.url), 'utf8')));
  assert.equal(browser, server, 'run `npm run sync` to refresh public/lib/planner.js');
});
