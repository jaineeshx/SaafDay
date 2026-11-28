/** @import { Profile, TimeOfDay, TravelMode } from './types.js' */

/** @type {readonly TravelMode[]} */
export const MODES = Object.freeze(['car', 'motorcycle', 'transit', 'walk']);
/** @type {readonly TimeOfDay[]} */
export const TIMES = Object.freeze(['morning', 'afternoon', 'evening']);
export const MAX_DISTANCE_KM = 200;

/**
 * @param {unknown} value
 * @returns {value is number}
 */
export function isValidDistance(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_DISTANCE_KM;
}

/**
 * @template {string} T
 * @param {readonly T[]} allowed
 * @param {unknown} value
 * @returns {value is T}
 */
function isOneOf(allowed, value) {
  return allowed.some((item) => item === value);
}

/**
 * Returns a clean copy of a valid profile, or null. Values are never coerced, so
 * `'5'` is not accepted as a distance and unknown keys are dropped.
 * @param {unknown} value
 * @returns {Profile | null}
 */
export function validateProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { mode, distance, time, children, purifier, flexible } = /** @type {Record<string, unknown>} */ (value);
  if (
    !isOneOf(MODES, mode) ||
    !isOneOf(TIMES, time) ||
    !isValidDistance(distance) ||
    typeof children !== 'boolean' ||
    typeof purifier !== 'boolean' ||
    typeof flexible !== 'boolean'
  ) {
    return null;
  }
  return { mode, distance, time, children, purifier, flexible };
}
