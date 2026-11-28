import { method, queryParams, send } from '../lib/http.js';
import { fetchAirQuality } from '../lib/services/airQuality.js';
import { parseCoordinates } from '../lib/validation.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET')) return;
  const params = queryParams(req);
  const coordinates = parseCoordinates(params.get('lat'), params.get('lon'));
  if (!coordinates) return send(res, 400, { error: 'Valid latitude and longitude are required.' });
  try {
    const air = await fetchAirQuality(coordinates);
    return send(res, 200, air, { 'Cache-Control': 'public, max-age=300' });
  } catch (error) {
    console.error('Air-quality lookup failed:', error.message);
    return send(res, 502, { error: 'Air-quality data is unavailable. Please try again later.' });
  }
}
