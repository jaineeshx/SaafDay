import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateLimiter } from '../lib/rateLimit.js';

test('allows requests within the window and blocks when limit is exceeded', () => {
  const limiter = createRateLimiter({ windowMs: 10_000, max: 2 });
  const t0 = 1_000_000;

  assert.deepEqual(limiter.check('127.0.0.1:/api/explain', t0), {
    allowed: true, remaining: 1, retryAfterSeconds: 0
  });
  assert.deepEqual(limiter.check('127.0.0.1:/api/explain', t0 + 1000), {
    allowed: true, remaining: 0, retryAfterSeconds: 0
  });

  const blocked = limiter.check('127.0.0.1:/api/explain', t0 + 2000);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.equal(blocked.retryAfterSeconds, 8);

  // Separate keys are tracked independently.
  assert.equal(limiter.check('127.0.0.2:/api/explain', t0 + 2000).allowed, true);

  // After the window expires, requests are allowed again.
  assert.equal(limiter.check('127.0.0.1:/api/explain', t0 + 10_001).allowed, true);

  limiter.reset();
  assert.equal(limiter.check('127.0.0.1:/api/explain', t0 + 2000).remaining, 1);
});

