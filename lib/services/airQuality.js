/** @import { AirReading, ForecastHour } from '../../shared/types.js' */
import { isValidAqi } from '../../shared/aqi.js';
import { UPSTREAM_CACHE, UPSTREAM_URLS } from '../config.js';
import { createTtlCache } from '../cache.js';
import { UpstreamError } from '../errors.js';
import { fetchJson } from '../http.js';

/**
 * @param {any} data Raw Open-Meteo response.
 * @returns {AirReading}
 */
function normalize(data) {
  const { current, hourly, timezone } = data ?? {};
  if (
    !isValidAqi(current?.us_aqi) ||
    !Number.isFinite(current.time) ||
    !Array.isArray(hourly?.time) ||
    !Array.isArray(hourly.us_aqi) ||
    typeof timezone !== 'string'
  ) {
    throw new UpstreamError('Invalid air-quality response');
  }
  /** @type {ForecastHour[]} */
  const hours = hourly.time
    .map((/** @type {unknown} */ time, /** @type {number} */ index) => ({ time, aqi: hourly.us_aqi[index] }))
    .filter((/** @type {{ time: unknown, aqi: unknown }} */ hour) => Number.isFinite(hour.time) && isValidAqi(hour.aqi));
  return {
    aqi: current.us_aqi,
    pm25: Number.isFinite(current.pm2_5) ? current.pm2_5 : null,
    time: current.time,
    timezone,
    hours
  };
}

/**
 * Open-Meteo modelled current and 2-day hourly US AQI for a coordinate.
 * @param {{ cache?: import('../cache.js').TtlCache<AirReading> }} [options]
 * @returns {(coordinates: { latitude: number, longitude: number }) => Promise<AirReading>}
 */
export function createAirQualityClient({ cache = createTtlCache(UPSTREAM_CACHE) } = {}) {
  return ({ latitude, longitude }) =>
    cache.getOrLoad(`${latitude},${longitude}`, async () => {
      const url = new URL(UPSTREAM_URLS.airQuality);
      url.search = new URLSearchParams({
        latitude: String(latitude),
        longitude: String(longitude),
        current: 'us_aqi,pm2_5',
        hourly: 'us_aqi',
        forecast_days: '2',
        timeformat: 'unixtime',
        timezone: 'auto'
      }).toString();
      return normalize(await fetchJson(url));
    });
}

export const fetchAirQuality = createAirQualityClient();
