/** @import { Action, ActionId, AirReading, Profile, TravelMode } from '../shared/types.js' */
import { category } from '../shared/aqi.js';
import { tripImpact } from '../shared/emissions.js';
import { formatHour, upcomingHours } from '../shared/forecast.js';
import { MESSAGES } from './messages.js';

const STALE_READING_MS = 3 * 60 * 60 * 1000;
const MAX_FORECAST_ITEMS = 6;
const FORECAST_STEP_HOURS = 2;
/** Differences below this are reported as "no difference". */
const EMISSIONS_EPSILON_KG = 0.0001;

/**
 * Guards the `/api/air` payload before it drives rendering.
 * @param {any} air
 * @returns {air is AirReading}
 */
export function isCompleteAir(air) {
  return (
    Boolean(category(air?.aqi)) &&
    Number.isFinite(air.time) &&
    typeof air.timezone === 'string' &&
    Array.isArray(air.hours)
  );
}

/**
 * @param {AirReading} air
 * @param {number} [now] Epoch milliseconds.
 */
export function freshnessMessage(air, now = Date.now()) {
  return now - air.time * 1000 > STALE_READING_MS ? MESSAGES.planStale : MESSAGES.planReady;
}

/**
 * Suggest the most informative comparison: cleaner modes compare against a car, others against the bus.
 * @param {TravelMode} mode
 * @returns {TravelMode}
 */
export function defaultAlternative(mode) {
  return mode === 'transit' || mode === 'walk' ? 'car' : 'transit';
}

/**
 * Orders actions by `order`; unknown IDs keep their relative position at the end.
 * @param {Action[]} actions
 * @param {readonly ActionId[]} order
 */
export function orderActions(actions, order) {
  const rank = new Map(order.map((id, index) => [id, index]));
  return [...actions].sort((a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length));
}

/**
 * Every other upcoming hour, up to six, labelled in the location's time zone.
 * @param {AirReading} air
 * @param {number} [now] Epoch milliseconds.
 * @returns {{ label: string, aqi: number }[]}
 */
export function forecastEntries(air, now = Date.now()) {
  return upcomingHours(air.hours, now)
    .filter((_, index) => index % FORECAST_STEP_HOURS === 0)
    .slice(0, MAX_FORECAST_ITEMS)
    .map((hour) => ({ label: formatHour(hour.time, air.timezone), aqi: Math.round(hour.aqi) }));
}

/**
 * Model time in the location's time zone, falling back to UTC.
 * @param {AirReading} air
 */
export function formatModelTime(air) {
  try {
    return new Intl.DateTimeFormat('en', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: air.timezone
    }).format(air.time * 1000);
  } catch {
    return new Date(air.time * 1000).toUTCString();
  }
}

/**
 * Text for the trip comparison panel.
 * @param {Profile} profile
 * @param {TravelMode} alternative
 * @returns {{ value: string, description: string }}
 */
export function describeImpact(profile, alternative) {
  const comparison = tripImpact(profile.distance, profile.mode, alternative);
  if (!comparison) return { value: 'Unavailable', description: MESSAGES.impactUnavailable };
  const delta = comparison.difference;
  const direction = delta > EMISSIONS_EPSILON_KG ? 'less' : delta < -EMISSIONS_EPSILON_KG ? 'more' : 'difference in';
  return {
    value: `${Math.abs(delta).toFixed(2)} kg CO₂e`,
    description:
      `${direction} estimated emissions for one ${profile.distance} km trip. ` +
      `Baseline ${comparison.before.toFixed(2)} kg; alternative ${comparison.after.toFixed(2)} kg. ` +
      'Uses 2024 UK factors: average unknown-fuel car or motorbike with one occupant, or average local bus per passenger. ' +
      'Bus values are averages, not a prediction of the change to a bus service. ' +
      'Actual emissions vary by location and vehicle. Walking/cycling counts operational emissions only.'
  };
}
