import test from 'node:test';
import assert from 'node:assert/strict';
import { createTtlCache } from '../../lib/cache.js';

/** Manual clock for deterministic expiry. */
function clock() {
  let time = 0;
  return { now: () => time, advance: (/** @type {number} */ ms) => { time += ms; } };
}

test('returns the cached value until the TTL elapses', async () => {
  const { now, advance } = clock();
  const cache = createTtlCache({ ttlMs: 100, maxEntries: 10, now });
  let loads = 0;
  const load = async () => ++loads;
  assert.equal(await cache.getOrLoad('k', load), 1);
  advance(99);
  assert.equal(await cache.getOrLoad('k', load), 1);
  advance(1);
  assert.equal(await cache.getOrLoad('k', load), 2);
});

test('coalesces concurrent loads into one call', async () => {
  const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10 });
  let loads = 0;
  /** @type {(value: string) => void} */
  let resolve = () => {};
  const load = () => { loads++; return new Promise((r) => { resolve = r; }); };
  const first = cache.getOrLoad('k', load);
  const second = cache.getOrLoad('k', load);
  resolve('value');
  assert.deepEqual(await Promise.all([first, second]), ['value', 'value']);
  assert.equal(loads, 1);
});

test('does not cache rejected loads', async () => {
  const cache = createTtlCache({ ttlMs: 1000, maxEntries: 10 });
  await assert.rejects(cache.getOrLoad('k', async () => { throw new Error('boom'); }), /boom/);
  assert.equal(cache.size(), 0);
  assert.equal(await cache.getOrLoad('k', async () => 'ok'), 'ok');
});

test('evicts the oldest entry when full', async () => {
  const cache = createTtlCache({ ttlMs: 1000, maxEntries: 2 });
  await cache.getOrLoad('a', async () => 'a1');
  await cache.getOrLoad('b', async () => 'b1');
  await cache.getOrLoad('c', async () => 'c1');
  assert.equal(cache.size(), 2);
  assert.equal(await cache.getOrLoad('a', async () => 'a2'), 'a2', '"a" was evicted');
  assert.equal(await cache.getOrLoad('c', async () => 'c2'), 'c1', '"c" is still cached');
});
