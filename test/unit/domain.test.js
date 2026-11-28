import test from 'node:test';
import assert from 'node:assert/strict';
import { makePlan } from '../../shared/actions.js';
import { category, isValidAqi } from '../../shared/aqi.js';
import { EMISSION_FACTORS, tripImpact } from '../../shared/emissions.js';
import { bestForecast, formatHour, upcomingHours } from '../../shared/forecast.js';
import { validateProfile } from '../../shared/profile.js';
import { NOW, NOW_S, profile } from '../helpers/fixtures.js';

test('validateProfile returns a clean copy and never coerces malformed input', () => {
  const copy = validateProfile({ ...profile, extra: 'dropped' });
  assert.deepEqual(copy, profile);
  assert.notEqual(copy, profile);
  for (const invalid of [null, undefined, [], 'car', {}, { ...profile, distance: -1 }, { ...profile, distance: 200.1 },
    { ...profile, distance: '5' }, { ...profile, distance: NaN }, { ...profile, mode: 'plane' },
    { ...profile, mode: '__proto__' }, { ...profile, time: 'night' }, { ...profile, children: 'true' },
    { ...profile, purifier: 1 }, { ...profile, flexible: null }]) {
    assert.equal(validateProfile(invalid), null, JSON.stringify(invalid));
  }
  assert.deepEqual(validateProfile({ ...profile, distance: 0 }), { ...profile, distance: 0 });
  assert.deepEqual(validateProfile({ ...profile, distance: 200 }), { ...profile, distance: 200 });
});

test('category maps every US AQI band boundary and rejects invalid values', () => {
  for (const [value, expected] of /** @type {[number, string][]} */ ([[0, 'Good'], [50, 'Good'], [50.5, 'Moderate'],
    [100, 'Moderate'], [101, 'Unhealthy for sensitive groups'], [150, 'Unhealthy for sensitive groups'],
    [151, 'Unhealthy'], [200, 'Unhealthy'], [201, 'Very unhealthy'], [300, 'Very unhealthy'], [301, 'Hazardous'],
    [5000, 'Hazardous']])) {
    assert.equal(category(value)?.label, expected, String(value));
  }
  for (const invalid of [-1, NaN, Infinity, '50', null, undefined]) assert.equal(category(invalid), null);
  assert.ok(Object.isFrozen(category(10)), 'bands are immutable');
  assert.equal(isValidAqi(0), true);
});

test('upcomingHours keeps a 12-hour inclusive window and drops invalid entries', () => {
  const hours = [{ time: NOW_S - 1, aqi: 9 }, { time: NOW_S, aqi: 1 }, { time: NOW_S + 12 * 3600, aqi: 2 },
    { time: NOW_S + 12 * 3600 + 1, aqi: 3 }, { time: NaN, aqi: 4 }, { time: NOW_S + 60, aqi: -1 }];
  assert.deepEqual(upcomingHours(hours, NOW).map((hour) => hour.aqi), [1, 2]);
});

test('bestForecast picks the lowest upcoming AQI, keeping the earliest on ties', () => {
  const hours = [{ time: NOW_S + 3600, aqi: 75 }, { time: NOW_S + 7200, aqi: 35 }, { time: NOW_S + 9000, aqi: 35 },
    { time: NOW_S + 13 * 3600, aqi: 2 }];
  assert.deepEqual(bestForecast(hours, NOW), { time: NOW_S + 7200, aqi: 35 });
  assert.equal(bestForecast([], NOW), null);
});

test('formatHour uses the location time zone and falls back to UTC', () => {
  assert.equal(formatHour(NOW_S, 'Asia/Kolkata'), '5:30 AM');
  assert.match(formatHour(NOW_S, 'Invalid/Zone'), /12:00 AM UTC/);
});

test('makePlan tailors outdoor advice to AQI band, household and flexibility', () => {
  const air = { aqi: 180, timezone: 'UTC', hours: [{ time: NOW_S + 3600, aqi: 80 }] };
  const plan = makePlan(profile, air, NOW);
  assert.deepEqual(plan.map((action) => action.id), ['outside', 'home', 'travel']);
  assert.equal(plan[0].title, 'Make outdoor time gentler');
  assert.match(plan[0].description, /outdoor play.*morning/);
  assert.match(plan[0].description, /around 1:00 AM \(US AQI 80\)/);
  assert.match(plan[0].why, /does not guarantee safe air/);

  const adult = makePlan({ ...profile, children: false, flexible: false }, air, NOW);
  assert.match(adult[0].description, /strenuous outdoor activities/);
  assert.doesNotMatch(adult[0].description, /US AQI 80/, 'inflexible households get no time shift');

  const good = makePlan(profile, { aqi: 40, hours: [] }, NOW);
  assert.equal(good[0].title, 'Check before heading out');
});

test('makePlan only suggests a better time when it is meaningfully cleaner', () => {
  const air = (/** @type {number} */ best) => ({ aqi: 150, timezone: 'UTC', hours: [{ time: NOW_S + 3600, aqi: best }] });
  assert.doesNotMatch(makePlan(profile, air(140), NOW)[0].description, /lowest forecast/);
  assert.match(makePlan(profile, air(139), NOW)[0].description, /lowest forecast/);
});

test('makePlan adds severe-smog guidance above AQI 200', () => {
  const [outside, home] = makePlan(profile, { aqi: 201, hours: [] }, NOW);
  assert.equal(outside.tag, 'Severe smog');
  assert.match(outside.description, /children's morning play indoors.*N95\/FFP2/);
  assert.match(home.description, /damp-mop/);
  const [adultOutside] = makePlan({ ...profile, children: false }, { aqi: 260, hours: [] }, NOW);
  assert.match(adultOutside.description, /exercise and non-essential errands indoors/);
  assert.doesNotMatch(makePlan(profile, { aqi: 200, hours: [] }, NOW)[1].description, /damp-mop/);
});

test('makePlan adapts home and travel actions and gives every action an alternate', () => {
  const withPurifier = makePlan({ ...profile, purifier: true, mode: 'walk' }, { aqi: 120, hours: [] }, NOW);
  assert.equal(withPurifier[1].title, 'Make your purifier count');
  assert.equal(withPurifier[2].title, 'Keep your route flexible');
  assert.equal(makePlan({ ...profile, mode: 'motorcycle' }, { aqi: 120 }, NOW)[2].title, 'Rethink one trip');
  for (const action of withPurifier) {
    assert.ok(action.alternate.title && action.alternate.description && action.alternate.why);
  }
});

test('makePlan returns independent objects and rejects invalid input', () => {
  const first = makePlan(profile, { aqi: 50 }, NOW);
  first[0].alternate.title = 'changed';
  first[0].description = 'changed';
  const second = makePlan(profile, { aqi: 50 }, NOW);
  assert.equal(second[0].alternate.title, 'Plan an indoor alternative');
  assert.notEqual(second[0].description, 'changed');
  assert.throws(() => makePlan(profile, { aqi: -1 }), /Invalid plan inputs/);
  assert.throws(() => makePlan(/** @type {any} */ ({ ...profile, mode: 'jet' }), { aqi: 50 }), /Invalid plan inputs/);
});

test('tripImpact compares one trip using the published factors', () => {
  const comparison = tripImpact(10, 'car', 'transit');
  assert.ok(comparison);
  assert.ok(Math.abs(comparison.before - 10 * EMISSION_FACTORS.car) < 1e-10);
  assert.ok(Math.abs(comparison.after - 1.2999) < 1e-10);
  assert.ok(comparison.difference > 0);
  assert.ok((tripImpact(10, 'walk', 'car')?.difference ?? 0) < 0);
  assert.equal(tripImpact(0, 'car', 'car')?.difference, 0);
  for (const args of [[201, 'car', 'walk'], [-1, 'car', 'walk'], ['10', 'car', 'walk'], [10, '__proto__', 'walk'],
    [10, 'car', 'toString']]) {
    assert.equal(tripImpact(...args), null, JSON.stringify(args));
  }
});
