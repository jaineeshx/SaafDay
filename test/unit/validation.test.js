import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCityQuery, parseCoordinates } from '../../lib/validation.js';

test('parseCityQuery trims and accepts Unicode place names', () => {
  assert.equal(parseCityQuery('  São Paulo '), 'São Paulo');
  assert.equal(parseCityQuery("Coeur d'Alene"), "Coeur d'Alene");
  assert.equal(parseCityQuery('St. Louis'), 'St. Louis');
  assert.equal(parseCityQuery('新德里'), '新德里');
  assert.equal(parseCityQuery('a'.repeat(80)), 'a'.repeat(80));
});

test('parseCityQuery rejects short, long, markup and non-string input', () => {
  for (const bad of ['x', '', '   ', 'a'.repeat(81), '<script>', 'Paris1', 'a;b', null, undefined, 42, ['Paris']]) {
    assert.equal(parseCityQuery(bad), null, String(bad));
  }
});

test('parseCoordinates accepts boundaries and rejects invalid values', () => {
  assert.deepEqual(parseCoordinates('90', '-180'), { latitude: 90, longitude: -180 });
  assert.deepEqual(parseCoordinates('28.65', '77.23'), { latitude: 28.65, longitude: 77.23 });
  for (const [lat, lon] of [['90.1', '0'], ['0', '180.1'], ['', '0'], ['0', ' '], ['abc', '0'],
    ['Infinity', '0'], [null, '0'], ['0', null], [undefined, undefined], [1, 2]]) {
    assert.equal(parseCoordinates(lat, lon), null, `${lat},${lon}`);
  }
});
