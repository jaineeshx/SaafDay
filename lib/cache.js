/**
 * @template T
 * @typedef {object} TtlCache
 * @property {(key: string, load: () => Promise<T>) => Promise<T>} getOrLoad
 *   Returns a fresh cached value or calls `load` once, sharing the pending promise with
 *   concurrent callers. Failed loads are not cached.
 * @property {() => number} size
 */

/**
 * Bounded in-memory TTL cache with in-flight request coalescing. Oldest entries are
 * evicted first once `maxEntries` is reached.
 * @template T
 * @param {{ ttlMs: number, maxEntries: number, now?: () => number }} options
 * @returns {TtlCache<T>}
 */
export function createTtlCache({ ttlMs, maxEntries, now = Date.now }) {
  /** @type {Map<string, { expires: number, value: Promise<T> }>} */
  const entries = new Map();

  return {
    getOrLoad(key, load) {
      const cached = entries.get(key);
      if (cached && cached.expires > now()) return cached.value;
      entries.delete(key);
      if (entries.size >= maxEntries) {
        const oldest = entries.keys().next();
        if (!oldest.done) entries.delete(oldest.value);
      }
      const value = load();
      entries.set(key, { expires: now() + ttlMs, value });
      value.catch(() => {
        if (entries.get(key)?.value === value) entries.delete(key);
      });
      return value;
    },
    size: () => entries.size
  };
}
