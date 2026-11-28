/** @import { AqiCategory } from './types.js' */

export const MAX_AQI = 1000;

/** US EPA AQI bands, ordered by inclusive upper bound. */
const AQI_BANDS = /** @type {readonly AqiCategory[]} */ (
  Object.freeze([
    { max: 50, label: 'Good', tone: 'good', advice: 'A better day for outdoor time.' },
    { max: 100, label: 'Moderate', tone: 'moderate', advice: 'Unusually sensitive people may need to take care.' },
    {
      max: 150,
      label: 'Unhealthy for sensitive groups',
      tone: 'sensitive',
      advice: 'Sensitive groups should consider reducing prolonged outdoor exertion.'
    },
    { max: 200, label: 'Unhealthy', tone: 'unhealthy', advice: 'Consider reducing prolonged outdoor exertion.' },
    {
      max: 300,
      label: 'Very unhealthy',
      tone: 'very-unhealthy',
      advice: 'Avoid prolonged outdoor exertion and follow local health guidance.'
    },
    { max: Infinity, label: 'Hazardous', tone: 'hazardous', advice: 'Follow local emergency and health guidance.' }
  ].map((band) => Object.freeze(band)))
);

/**
 * @param {unknown} value
 * @returns {value is number}
 */
export function isValidAqi(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * @param {unknown} aqi
 * @returns {AqiCategory | null} The band containing `aqi`, or null for invalid input.
 */
export function category(aqi) {
  if (!isValidAqi(aqi)) return null;
  return AQI_BANDS.find((band) => aqi <= band.max) ?? null;
}
