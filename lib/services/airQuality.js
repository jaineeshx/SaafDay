import { fetchJson } from '../http.js';
import { isValidAqi } from '../validation.js';

const ENDPOINT = 'https://air-quality-api.open-meteo.com/v1/air-quality';

/** Fetches and validates modelled current and hourly US AQI for a coordinate. */
export async function fetchAirQuality({ latitude, longitude }) {
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({
    latitude, longitude, current: 'us_aqi,pm2_5',
    hourly: 'us_aqi', forecast_days: '2', timeformat: 'unixtime', timezone: 'auto'
  });
  const { current, hourly, timezone } = await fetchJson(url);
  if (!current || !isValidAqi(current.us_aqi) || !Number.isFinite(current.time) ||
      !Array.isArray(hourly?.time) || !Array.isArray(hourly.us_aqi) || typeof timezone !== 'string') {
    throw new Error('Invalid air-quality response');
  }
  const hours = hourly.time
    .map((time, index) => ({ time, aqi: hourly.us_aqi[index] }))
    .filter((hour) => Number.isFinite(hour.time) && isValidAqi(hour.aqi));
  return {
    aqi: current.us_aqi,
    pm25: Number.isFinite(current.pm2_5) ? current.pm2_5 : null,
    time: current.time, timezone, hours
  };
}
