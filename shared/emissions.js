/** @import { TravelMode, TripComparison } from './types.js' */
import { isValidDistance, MODES } from './profile.js';

/**
 * UK Government 2024 conversion factors in kg CO₂e per km: average unknown-fuel car and
 * motorbike (single occupant, vehicle-km) and average local bus (passenger-km).
 * @type {Readonly<Record<TravelMode, number>>}
 */
export const EMISSION_FACTORS = Object.freeze({ car: 0.16691, motorcycle: 0.11367, transit: 0.12999, walk: 0 });

/**
 * @param {unknown} mode
 * @returns {mode is TravelMode}
 */
function isMode(mode) {
  return MODES.some((item) => item === mode);
}

/**
 * Compares emissions of one trip by the usual mode against an alternative.
 * @param {unknown} distance One-way km.
 * @param {unknown} baseline
 * @param {unknown} alternative
 * @returns {TripComparison | null} Null for invalid input.
 */
export function tripImpact(distance, baseline, alternative) {
  if (!isValidDistance(distance) || !isMode(baseline) || !isMode(alternative)) return null;
  const before = distance * EMISSION_FACTORS[baseline];
  const after = distance * EMISSION_FACTORS[alternative];
  return { before, after, difference: before - after };
}
