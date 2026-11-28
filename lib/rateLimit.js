/**
 * In-memory sliding-window rate limiter for local/Node server protection.
 * Note: For distributed serverless deployments (e.g. Vercel), pair this with
 * network-level rate limiting (such as Vercel Firewall).
 */
export function createRateLimiter({ windowMs = 60_000, max = 30 } = {}) {
  const hits = new Map();

  return {
    /**
     * Checks whether a key (typically client IP + route) is within the limit.
     * @param {string} key
     * @param {number} [now]
     * @returns {{ allowed: boolean, remaining: number, retryAfterSeconds: number }}
     */
    check(key, now = Date.now()) {
      const cutoff = now - windowMs;
      const timestamps = (hits.get(key) || []).filter((ts) => ts > cutoff);

      if (timestamps.length >= max) {
        hits.set(key, timestamps);
        const oldest = timestamps[0];
        const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
        return { allowed: false, remaining: 0, retryAfterSeconds };
      }

      timestamps.push(now);
      hits.set(key, timestamps);

      // Periodically prune stale keys to keep memory bounded.
      if (hits.size > 1000) {
        for (const [entryKey, entryTimes] of hits.entries()) {
          if (entryTimes.every((ts) => ts <= cutoff)) hits.delete(entryKey);
        }
      }

      return { allowed: true, remaining: max - timestamps.length, retryAfterSeconds: 0 };
    },

    reset() {
      hits.clear();
    }
  };
}

