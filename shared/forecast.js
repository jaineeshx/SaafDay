/** @import { ForecastHour } from './types.js' */
import { isValidAqi } from './aqi.js';

export const FORECAST_WINDOW_MS = 12 * 60 * 60 * 1000;

/**
 * Valid forecast hours from `now` up to 12 hours ahead (inclusive).
 * @param {readonly ForecastHour[]} hours
 * @param {number} [now] Epoch milliseconds.
 * @returns {ForecastHour[]}
 */
export function upcomingHours(hours, now = Date.now()) {
  return hours.filter((hour) => {
    const ms = hour.time * 1000;
    return Number.isFinite(ms) && ms >= now && ms <= now + FORECAST_WINDOW_MS && isValidAqi(hour.aqi);
  });
}

/**
 * @param {readonly ForecastHour[]} hours
 * @param {number} [now] Epoch milliseconds.
 * @returns {ForecastHour | null} The upcoming hour with the lowest AQI.
 */
export function bestForecast(hours, now = Date.now()) {
  return upcomingHours(hours, now).reduce(
    /** @param {ForecastHour | null} best */ (best, hour) => (!best || hour.aqi < best.aqi ? hour : best),
    null
  );
}

/**
 * Formats a Unix timestamp as a local hour, falling back to UTC for unknown time zones.
 * @param {number} timestamp Unix seconds.
 * @param {string} [timezone] IANA time zone.
 */
export function formatHour(timestamp, timezone) {
  const options = /** @type {const} */ ({ hour: 'numeric', minute: '2-digit' });
  try {
    return new Intl.DateTimeFormat('en', { ...options, timeZone: timezone }).format(timestamp * 1000);
  } catch {
    return new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC', timeZoneName: 'short' }).format(
      timestamp * 1000
    );
  }
}
