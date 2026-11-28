import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlan } from '../../shared/actions.js';
import { fetchActionOrder, fetchAir, searchCities } from '../../public/js/api.js';
import { announcement, applyControl, cardControls, INITIAL_CHOICE, visibleContent } from '../../public/js/choices.js';
import { cityLabel, validCity } from '../../public/js/city.js';
import { createLatestRequest, isAbortError } from '../../public/js/latestRequest.js';
import { MESSAGES } from '../../public/js/messages.js';
import {
  defaultAlternative, describeImpact, forecastEntries, formatModelTime, freshnessMessage, isCompleteAir, orderActions
} from '../../public/js/plan.js';
import { clearSaved, loadSaved, saveProfile, STORAGE_KEY } from '../../public/js/storage.js';
import { json, mockFetch } from '../helpers/fetchMock.js';
import { city, NOW, NOW_S, profile } from '../helpers/fixtures.js';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (/** @type {string} */ key) => data.get(key) ?? null,
    setItem: (/** @type {string} */ key, /** @type {string} */ value) => void data.set(key, value),
    removeItem: (/** @type {string} */ key) => void data.delete(key)
  };
}

/** @type {import('../../shared/types.js').AirReading} */
const air = { aqi: 120, pm25: 40, time: NOW_S, timezone: 'UTC', hours: [] };

test('cityLabel de-duplicates repeated parts and skips empty ones', () => {
  assert.equal(cityLabel(city), 'Delhi, India');
  assert.equal(cityLabel({ ...city, region: '', country: '' }), 'Delhi');
  assert.equal(cityLabel({ ...city, region: 'Ontario', country: 'Canada', name: 'London' }), 'London, Ontario, Canada');
});

test('validCity rejects malformed or out-of-range cities', () => {
  assert.equal(validCity(city), true);
  for (const bad of [null, 'Delhi', {}, { ...city, latitude: 91 }, { ...city, longitude: -181 }, { ...city, longitude: '1' },
    { ...city, name: 'x'.repeat(101) }, { ...city, region: null }]) {
    assert.equal(validCity(bad), false, JSON.stringify(bad));
  }
});

test('saved preferences round-trip; invalid data is ignored and malformed JSON throws', () => {
  const storage = memoryStorage();
  assert.equal(loadSaved(storage), null);
  saveProfile(profile, city, storage);
  assert.deepEqual(loadSaved(storage), { profile, city });
  storage.setItem(STORAGE_KEY, JSON.stringify({ profile: { ...profile, mode: 'plane' }, city }));
  assert.equal(loadSaved(storage), null);
  storage.setItem(STORAGE_KEY, JSON.stringify({ profile, city: { ...city, latitude: 999 } }));
  assert.equal(loadSaved(storage), null);
  storage.setItem(STORAGE_KEY, '{broken');
  assert.throws(() => loadSaved(storage), SyntaxError);
  clearSaved(storage);
  assert.equal(storage.getItem(STORAGE_KEY), null);
});

test('card choices: add, swap and skip are reversible and announced', () => {
  const [action] = makePlan(profile, { aqi: 120 }, NOW);
  const planned = applyControl(INITIAL_CHOICE, 'planned');
  assert.deepEqual(planned, { alternate: false, state: 'planned' });
  assert.equal(announcement(action, planned, 'planned'), `${action.title} added to your day.`);
  assert.deepEqual(applyControl(planned, 'planned'), INITIAL_CHOICE);
  assert.equal(announcement(action, INITIAL_CHOICE, 'planned'), `${action.title} removed from your day.`);

  const skipped = applyControl(planned, 'skip');
  assert.equal(skipped.state, 'skipped', 'skipping replaces planned');
  assert.equal(announcement(action, skipped, 'skip'), `${action.title} skipped.`);
  assert.equal(announcement(action, applyControl(skipped, 'skip'), 'skip'), `${action.title} restored.`);

  const swapped = applyControl(planned, 'alternate');
  assert.deepEqual(swapped, { alternate: true, state: 'none' }, 'swapping resets planned/skipped');
  assert.equal(visibleContent(action, swapped), action.alternate);
  assert.equal(announcement(action, swapped, 'alternate'), `Showing ${action.alternate.title}.`);
  assert.ok(Object.isFrozen(INITIAL_CHOICE));
});

test('card controls keep constant labels and expose state only through aria-pressed', () => {
  const states = (/** @type {import('../../public/js/choices.js').Choice} */ choice) =>
    cardControls(choice).map(({ control, label, pressed }) => [control, label, pressed]);
  assert.deepEqual(states(INITIAL_CHOICE),
    [['planned', 'Add to my day', false], ['alternate', 'Try another idea', false], ['skip', 'Skip', false]]);
  assert.deepEqual(states({ alternate: true, state: 'skipped' }),
    [['planned', 'Add to my day', false], ['alternate', 'Try another idea', true], ['skip', 'Skip', true]]);
  assert.equal(cardControls({ alternate: false, state: 'planned' })[0].pressed, true);
});

test('isCompleteAir and freshnessMessage guard incomplete or stale readings', () => {
  assert.equal(isCompleteAir(air), true);
  for (const bad of [null, { ...air, aqi: -1 }, { ...air, time: NaN }, { ...air, timezone: 1 }, { ...air, hours: null }]) {
    assert.equal(isCompleteAir(bad), false);
  }
  assert.equal(freshnessMessage(air, NOW + 3 * 3600_000), MESSAGES.planReady);
  assert.equal(freshnessMessage(air, NOW + 3 * 3600_000 + 1), MESSAGES.planStale);
});

test('forecastEntries shows every other upcoming hour, at most six, in local time', () => {
  const hours = Array.from({ length: 20 }, (_, i) => ({ time: NOW_S + i * 3600, aqi: 100 + i + 0.4 }));
  const entries = forecastEntries({ ...air, hours, timezone: 'Asia/Kolkata' }, NOW);
  assert.equal(entries.length, 6);
  assert.deepEqual(entries[0], { label: '5:30 AM', aqi: 100 });
  assert.deepEqual(entries[1], { label: '7:30 AM', aqi: 102 });
  assert.deepEqual(forecastEntries(air, NOW), []);
});

test('formatModelTime formats in the location time zone with a UTC fallback', () => {
  assert.equal(formatModelTime({ ...air, timezone: 'Asia/Kolkata' }), 'Jan 1, 5:30 AM');
  assert.match(formatModelTime({ ...air, timezone: 'Not/AZone' }), /GMT$/);
});

test('describeImpact reports less, more or no difference with both baselines', () => {
  assert.match(describeImpact(profile, 'transit').description, /^less estimated emissions for one 5 km trip/);
  assert.equal(describeImpact(profile, 'walk').value, '0.83 kg CO₂e');
  assert.match(describeImpact({ ...profile, mode: 'walk' }, 'car').description, /^more /);
  assert.match(describeImpact(profile, 'car').description, /^difference in /);
  assert.deepEqual(describeImpact({ ...profile, distance: 500 }, 'car'),
    { value: 'Unavailable', description: MESSAGES.impactUnavailable });
});

test('defaultAlternative and orderActions', () => {
  assert.equal(defaultAlternative('car'), 'transit');
  assert.equal(defaultAlternative('motorcycle'), 'transit');
  assert.equal(defaultAlternative('walk'), 'car');
  assert.equal(defaultAlternative('transit'), 'car');
  const actions = makePlan(profile, { aqi: 120 }, NOW);
  assert.deepEqual(orderActions(actions, ['travel', 'outside', 'home']).map((a) => a.id), ['travel', 'outside', 'home']);
  assert.deepEqual(orderActions(actions, ['home']).map((a) => a.id), ['home', 'outside', 'travel']);
  assert.deepEqual(actions.map((a) => a.id), ['outside', 'home', 'travel'], 'input is not mutated');
});

test('createLatestRequest aborts superseded requests and marks them stale', () => {
  const slot = createLatestRequest();
  const first = slot.start();
  const second = slot.start();
  assert.equal(first.signal.aborted, true);
  assert.equal(first.isCurrent(), false);
  assert.equal(second.isCurrent(), true);
  slot.cancel();
  assert.equal(second.signal.aborted, true);
  assert.equal(second.isCurrent(), false);
  slot.cancel();
  assert.equal(isAbortError(new DOMException('x', 'AbortError')), true);
  assert.equal(isAbortError(new Error('x')), false);
});

test('API client encodes queries and surfaces server error messages', async (t) => {
  const calls = mockFetch(t, (url) => {
    if (url.includes('/api/locations')) return json({ locations: [city] });
    if (url.includes('/api/air')) return json({ error: 'Air-quality data is unavailable.' }, 502);
    return json({ order: ['home', 'outside', 'travel'] });
  });
  assert.deepEqual(await searchCities('São Paulo & co'), [city]);
  assert.equal(calls[0].url, '/api/locations?q=S%C3%A3o+Paulo+%26+co');
  await assert.rejects(fetchAir(city), /Air-quality data is unavailable/);
  assert.equal(calls[1].url, '/api/air?lat=28.65&lon=77.23');
  assert.deepEqual(await fetchActionOrder(profile, 120), ['home', 'outside', 'travel']);
  assert.equal(calls[2].init?.method, 'POST');
  assert.deepEqual(JSON.parse(String(calls[2].init?.body)), { profile, aqi: 120 });
});

test('API client rejects non-JSON responses and malformed payloads', async (t) => {
  const replies = [new Response('oops', { status: 500 }), json({ locations: 'x' }), json({ order: [1] }), json({}, 500)];
  let index = 0;
  mockFetch(t, () => replies[index++]);
  await assert.rejects(searchCities('Delhi'), new RegExp(MESSAGES.invalidServerResponse));
  await assert.rejects(searchCities('Delhi'), new RegExp(MESSAGES.invalidCities));
  await assert.rejects(fetchActionOrder(profile, 1), new RegExp(MESSAGES.aiInvalid.slice(0, 20)));
  await assert.rejects(searchCities('Delhi'), new RegExp(MESSAGES.genericError));
});
