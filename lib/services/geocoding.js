/** @import { City } from '../../shared/types.js' */
import { UPSTREAM_CACHE, UPSTREAM_URLS } from '../config.js';
import { createTtlCache } from '../cache.js';
import { UpstreamError } from '../errors.js';
import { fetchJson } from '../http.js';

const MAX_RESULTS = 6;

/** @param {unknown} value */
const asText = (value) => (typeof value === 'string' ? value : '');

/**
 * @param {any} item
 * @returns {City | null}
 */
function toCity(item) {
  if (typeof item?.name !== 'string' || !Number.isFinite(item.latitude) || !Number.isFinite(item.longitude)) {
    return null;
  }
  return {
    name: item.name,
    region: asText(item.admin1),
    country: asText(item.country),
    latitude: item.latitude,
    longitude: item.longitude
  };
}

/**
 * Open-Meteo city search; malformed results are dropped.
 * @param {{ cache?: import('../cache.js').TtlCache<City[]> }} [options]
 * @returns {(query: string) => Promise<City[]>}
 */
export function createGeocoder({ cache = createTtlCache(UPSTREAM_CACHE) } = {}) {
  return (query) =>
    cache.getOrLoad(query.toLowerCase(), async () => {
      const url = new URL(UPSTREAM_URLS.geocoding);
      url.search = new URLSearchParams({ name: query, count: String(MAX_RESULTS), language: 'en', format: 'json' }).toString();
      const { results } = await fetchJson(url);
      if (results === undefined) return [];
      if (!Array.isArray(results)) throw new UpstreamError('Invalid location response');
      return results.map(toCity).filter((city) => city !== null);
    });
}

export const searchLocations = createGeocoder();
