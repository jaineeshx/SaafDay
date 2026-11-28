/** @import { City } from '../shared/types.js' */

const MAX_NAME_LENGTH = 100;

/**
 * "Name, Region, Country" without repeated or empty parts.
 * @param {City} city
 */
export function cityLabel(city) {
  return [...new Set([city.name, city.region, city.country].filter(Boolean))].join(', ');
}

/**
 * Validates a city from the API or from storage before it is trusted.
 * @param {unknown} value
 * @returns {value is City}
 */
export function validCity(value) {
  if (!value || typeof value !== 'object') return false;
  const city = /** @type {Record<string, unknown>} */ (value);
  return (
    typeof city.name === 'string' &&
    city.name.length <= MAX_NAME_LENGTH &&
    typeof city.region === 'string' &&
    typeof city.country === 'string' &&
    typeof city.latitude === 'number' &&
    Math.abs(city.latitude) <= 90 &&
    typeof city.longitude === 'number' &&
    Math.abs(city.longitude) <= 180
  );
}
