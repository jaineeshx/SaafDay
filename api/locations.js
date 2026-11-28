import { method, queryParams, send } from '../lib/http.js';
import { searchLocations } from '../lib/services/geocoding.js';
import { parseCityQuery } from '../lib/validation.js';

export default async function handler(req, res) {
  if (!method(req, res, 'GET')) return;
  const query = parseCityQuery(queryParams(req).get('q'));
  if (!query) return send(res, 400, { error: 'Enter a city name between 2 and 80 characters.' });
  try {
    const locations = await searchLocations(query);
    return send(res, 200, { locations }, { 'Cache-Control': 'public, max-age=300' });
  } catch (error) {
    console.error('Location lookup failed:', error.message);
    return send(res, 502, { error: 'City search is unavailable. Please try again.' });
  }
}
