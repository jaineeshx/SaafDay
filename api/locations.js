import { fetchJson, method, send } from '../lib/http.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET')) return;
  const query = new URL(req.url, 'http://localhost').searchParams.get('q')?.trim() || '';
  if (query.length < 2 || query.length > 80 || !/^[\p{L}\p{M}\s.'-]+$/u.test(query)) {
    return send(res, 400, { error: 'Enter a city name between 2 and 80 characters.' });
  }
  const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
  url.search = new URLSearchParams({ name: query, count: '6', language: 'en', format: 'json' });
  try {
    const data = await fetchJson(url);
    if (data.results !== undefined && !Array.isArray(data.results)) throw new Error('Invalid location response');
    const locations = (data.results || []).filter((item) =>
      typeof item.name === 'string' && Number.isFinite(item.latitude) && Number.isFinite(item.longitude))
      .map((item) => ({
        name: item.name, region: typeof item.admin1 === 'string' ? item.admin1 : '',
        country: typeof item.country === 'string' ? item.country : '',
        latitude: item.latitude, longitude: item.longitude
      }));
    return send(res, 200, { locations }, { 'Cache-Control': 'public, max-age=300' });
  } catch (error) {
    console.error('Location lookup failed:', error.message);
    return send(res, 502, { error: 'City search is unavailable. Please try again.' });
  }
}
