const CITY_PATTERN = /^[\p{L}\p{M}\s.'-]+$/u;

/** Returns trimmed city query, or null when it is not a plausible place name. */
export function parseCityQuery(value) {
  const query = typeof value === 'string' ? value.trim() : '';
  return query.length >= 2 && query.length <= 80 && CITY_PATTERN.test(query) ? query : null;
}

function parseBounded(value, limit) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
}

/** Returns { latitude, longitude } for valid coordinates, otherwise null. */
export function parseCoordinates(latitude, longitude) {
  const lat = parseBounded(latitude, 90);
  const lon = parseBounded(longitude, 180);
  return lat === null || lon === null ? null : { latitude: lat, longitude: lon };
}

export function isValidAqi(value) {
  return Number.isFinite(value) && value >= 0;
}
