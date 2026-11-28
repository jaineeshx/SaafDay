/**
 * @typedef {object} RateLimitResult
 * @property {boolean} allowed
 * @property {number} remaining Requests left in the current window.
 * @property {number} retryAfterSeconds 0 when allowed.
 */

/**
 * In-memory sliding-window rate limiter for the Node server. Memory is bounded: expired
 * keys are pruned, and once `maxKeys` clients are tracked the least recently seen is dropped.
 * Serverless deployments should add a distributed limit (e.g. Vercel Firewall) as well.
 * @param {{ windowMs?: number, max?: number, maxKeys?: number }} [options]
 */
export function createRateLimiter({ windowMs = 60_000, max = 30, maxKeys = 10_000 } = {}) {
  /** @type {Map<string, number[]>} Key → request timestamps, oldest first. */
  const hits = new Map();

  /** @param {number} cutoff */
  function prune(cutoff) {
    for (const [key, times] of hits) {
      if (times[times.length - 1] <= cutoff) hits.delete(key);
    }
    while (hits.size >= maxKeys) {
      const oldest = hits.keys().next();
      if (oldest.done) break;
      hits.delete(oldest.value);
    }
  }

  return {
    /**
     * Records a request for `key` (typically client IP + route) if within the limit.
     * @param {string} key
     * @param {number} [now] Epoch milliseconds.
     * @returns {RateLimitResult}
     */
    check(key, now = Date.now()) {
      const cutoff = now - windowMs;
      const timestamps = (hits.get(key) ?? []).filter((time) => time > cutoff);
      hits.delete(key);
      if (timestamps.length >= max) {
        hits.set(key, timestamps);
        const retryAfterSeconds = Math.max(1, Math.ceil((timestamps[0] + windowMs - now) / 1000));
        return { allowed: false, remaining: 0, retryAfterSeconds };
      }
      if (hits.size >= maxKeys) prune(cutoff);
      timestamps.push(now);
      hits.set(key, timestamps);
      return { allowed: true, remaining: max - timestamps.length, retryAfterSeconds: 0 };
    },

    /** Number of tracked keys (for monitoring and tests). */
    size: () => hits.size,

    reset() {
      hits.clear();
    }
  };
}
