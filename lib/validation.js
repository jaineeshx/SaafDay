const CITY_PATTERN = /^[\p{L}\p{M}\s.'-]+$/u;
const MIN_QUERY = 2;
const MAX_QUERY = 80;

/**
 * @param {unknown} value
 * @returns {string | null} The trimmed query, or null when it is not a plausible place name.
 */
export function parseCityQuery(value) {
  const query = typeof value === 'string' ? value.trim() : '';
  return query.length >= MIN_QUERY && query.length <= MAX_QUERY && CITY_PATTERN.test(query) ? query : null;
}

/**
 * @param {unknown} value
 * @param {number} limit
 */
function parseBounded(value, limit) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

/**
 * @param {unknown} latitude
 * @param {unknown} longitude
 * @returns {{ latitude: number, longitude: number } | null}
 */
export function parseCoordinates(latitude, longitude) {
  const lat = parseBounded(latitude, 90);
  const lon = parseBounded(longitude, 180);
  return lat === null || lon === null ? null : { latitude: lat, longitude: lon };
}
