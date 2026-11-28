import { fetchJson, method, send } from '../lib/http.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET')) return;
  const params = new URL(req.url, 'http://localhost').searchParams;
  const lat = params.get('lat'), lon = params.get('lon');
  if (lat === null || lon === null || lat.trim() === '' || lon.trim() === '' ||
      !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon)) ||
      Math.abs(Number(lat)) > 90 || Math.abs(Number(lon)) > 180) {
    return send(res, 400, { error: 'Valid latitude and longitude are required.' });
  }
  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  url.search = new URLSearchParams({
    latitude: lat, longitude: lon, current: 'us_aqi,pm2_5',
    hourly: 'us_aqi', forecast_days: '2', timeformat: 'unixtime', timezone: 'auto'
  });
  try {
    const data = await fetchJson(url);
    const current = data.current;
    const hourly = data.hourly;
    if (!current || !Number.isFinite(current.us_aqi) || current.us_aqi < 0 ||
        !Number.isFinite(current.time) || !hourly || !Array.isArray(hourly.time) ||
        !Array.isArray(hourly.us_aqi) || typeof data.timezone !== 'string') {
      throw new Error('Invalid air-quality response');
    }
    const hours = hourly.time.map((time, index) => ({ time, aqi: hourly.us_aqi[index] }))
      .filter((hour) => Number.isFinite(hour.time) && Number.isFinite(hour.aqi) && hour.aqi >= 0);
    return send(res, 200, {
      aqi: current.us_aqi, pm25: Number.isFinite(current.pm2_5) ? current.pm2_5 : null,
      time: current.time, timezone: data.timezone, hours
    }, { 'Cache-Control': 'public, max-age=300' });
  } catch (error) {
    console.error('Air-quality lookup failed:', error.message);
    return send(res, 502, { error: 'Air-quality data is unavailable. Please try again later.' });
  }
}
