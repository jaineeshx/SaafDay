import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../../lib/rateLimit.js';

const T0 = 1_000_000;

test('allows requests within the window and blocks with Retry-After once exceeded', () => {
  const limiter = createRateLimiter({ windowMs: 10_000, max: 2 });
  assert.deepEqual(limiter.check('ip:/api', T0), { allowed: true, remaining: 1, retryAfterSeconds: 0 });
  assert.deepEqual(limiter.check('ip:/api', T0 + 1000), { allowed: true, remaining: 0, retryAfterSeconds: 0 });
  assert.deepEqual(limiter.check('ip:/api', T0 + 2000), { allowed: false, remaining: 0, retryAfterSeconds: 8 });
  assert.equal(limiter.check('other:/api', T0 + 2000).allowed, true, 'keys are independent');
});

test('the window slides: requests are allowed again as old ones expire', () => {
  const limiter = createRateLimiter({ windowMs: 10_000, max: 2 });
  limiter.check('k', T0);
  limiter.check('k', T0 + 5000);
  assert.equal(limiter.check('k', T0 + 9999).allowed, false);
  assert.deepEqual(limiter.check('k', T0 + 10_001), { allowed: true, remaining: 0, retryAfterSeconds: 0 });
  assert.equal(limiter.check('k', T0 + 10_002).allowed, false, 'the T0+5000 request is still in the window');
});

test('blocked requests do not extend the penalty', () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
  limiter.check('k', T0);
  for (let t = 1; t < 1000; t += 100) assert.equal(limiter.check('k', T0 + t).allowed, false);
  assert.equal(limiter.check('k', T0 + 1001).allowed, true);
});

test('memory stays bounded: expired keys are pruned and the least recently seen key is evicted', () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 5, maxKeys: 3 });
  limiter.check('a', T0);
  limiter.check('b', T0);
  limiter.check('c', T0 + 10);
  limiter.check('d', T0 + 1005);
  assert.equal(limiter.size(), 2, 'a and b expired and were pruned');
  limiter.check('e', T0 + 1006);
  limiter.check('f', T0 + 1007);
  assert.equal(limiter.size(), 3);
  assert.equal(limiter.check('c', T0 + 1008).remaining, 4, 'evicted key starts fresh');
  limiter.reset();
  assert.equal(limiter.size(), 0);
});
