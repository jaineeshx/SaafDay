import test from 'node:test';
import assert from 'node:assert/strict';
import { bestForecast, category, formatHour, makePlan, tripImpact, upcomingHours, validateProfile } from '../lib/planner.js';

const profile = { mode: 'car', distance: 5, time: 'morning', children: true, purifier: false, flexible: true };
const now = Date.UTC(2026, 0, 1, 0);

test('validates household inputs without coercing malformed data', () => {
  assert.deepEqual(validateProfile(profile), profile);
  for (const invalid of [null, {}, { ...profile, distance: -1 }, { ...profile, distance: 201 },
    { ...profile, distance: '5' }, { ...profile, mode: 'plane' }, { ...profile, children: 'true' }]) {
    assert.equal(validateProfile(invalid), null);
  }
});

test('classifies US AQI boundaries correctly', () => {
  for (const [value, expected] of [[0, 'Good'], [50, 'Good'], [51, 'Moderate'], [100, 'Moderate'],
    [101, 'Unhealthy for sensitive groups'], [150, 'Unhealthy for sensitive groups'], [151, 'Unhealthy'],
    [200, 'Unhealthy'], [201, 'Very unhealthy'], [300, 'Very unhealthy'], [301, 'Hazardous']]) {
    assert.equal(category(value).label, expected);
  }
  assert.equal(category(-1), null);
  assert.equal(category(NaN), null);
});

test('only considers valid future forecast hours within 12 hours', () => {
  const hours = [
    { time: now / 1000 - 3600, aqi: 1 },
    { time: now / 1000 + 3600, aqi: 75 },
    { time: now / 1000 + 7200, aqi: 35 },
    { time: now / 1000 + 13 * 3600, aqi: 2 },
    { time: now / 1000 + 3600, aqi: null }
  ];
  assert.equal(bestForecast(hours, now).aqi, 35);
  assert.equal(bestForecast([], now), null);
});

test('tailors actions to air, flexibility, household and travel', () => {
  const air = { aqi: 180, timezone: 'UTC', hours: [{ time: now / 1000 + 3600, aqi: 80 }] };
  const actions = makePlan(profile, air, now);
  assert.deepEqual(actions.map((a) => a.id), ['outside', 'home', 'travel']);
  assert.match(actions[0].description, /play/);
  assert.match(actions[0].description, /morning/);
  assert.match(actions[0].description, /80/);
  assert.match(actions[2].description, /public transport/);
  const changed = makePlan({ ...profile, flexible: false, purifier: true, mode: 'walk' }, air, now);
  assert.doesNotMatch(changed[0].description, /80/);
  assert.ok(actions.every((action) => action.alternate.title && action.alternate.description));
  assert.match(changed.find((action) => action.id === 'home').description, /purifier/);
  assert.match(changed.find((action) => action.id === 'travel').description, /avoids/);
  assert.throws(() => makePlan(profile, { aqi: null }));
});

test('calculates one-way trip emissions and handles increases and invalid inputs', () => {
  const comparison = tripImpact(10, 'car', 'transit');
  assert.ok(Math.abs(comparison.before - 1.6691) < 1e-10);
  assert.ok(Math.abs(comparison.after - 1.2999) < 1e-10);
  assert.ok(comparison.difference > 0);
  assert.ok(tripImpact(10, 'walk', 'car').difference < 0);
  assert.equal(tripImpact(0, 'car', 'car').difference, 0);
  assert.equal(tripImpact(201, 'car', 'walk'), null);
  assert.equal(tripImpact(10, '__proto__', 'walk'), null);
});

test('tailors severe smog guidance for AQI above 200 and handles Good AQI and invalid timezones', () => {
  const severeAir = { aqi: 260, timezone: 'Asia/Kolkata', hours: [] };
  const severeActions = makePlan(profile, severeAir, now);
  assert.equal(severeActions[0].tag, 'Severe smog');
  assert.match(severeActions[0].description, /N95\/FFP2/);
  assert.match(severeActions[1].description, /damp-mop/);

  const goodActions = makePlan({ ...profile, children: false, flexible: false }, { aqi: 35, timezone: 'UTC', hours: [] }, now);
  assert.equal(goodActions[0].title, 'Check before heading out');

  assert.match(formatHour(now / 1000, 'Invalid/Timezone'), /UTC/);
});

test('upcomingHours keeps the window inclusive and drops invalid entries', () => {
  const t = now / 1000;
  const hours = [{ time: t, aqi: 1 }, { time: t + 12 * 3600, aqi: 2 }, { time: t + 12 * 3600 + 1, aqi: 3 },
    { time: NaN, aqi: 4 }, { time: t + 60, aqi: -1 }];
  assert.deepEqual(upcomingHours(hours, now).map((h) => h.aqi), [1, 2]);
});

test('makePlan does not share mutable alternates between calls', () => {
  const air = { aqi: 50, timezone: 'UTC', hours: [] };
  const first = makePlan(profile, air, now);
  first[0].alternate.title = 'changed';
  assert.equal(makePlan(profile, air, now)[0].alternate.title, 'Plan an indoor alternative');
});
