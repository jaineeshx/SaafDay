import { PUBLIC_CACHE_SECONDS } from '../lib/config.js';
import { HttpError } from '../lib/errors.js';
import { queryParams } from '../lib/http.js';
import { createRoute } from '../lib/route.js';
import { searchLocations } from '../lib/services/geocoding.js';
import { parseCityQuery } from '../lib/validation.js';

/** GET /api/locations?q=<city> → { locations: City[] } */
export default createRoute({
  method: 'GET',
  name: 'locations',
  unavailableMessage: 'City search is unavailable. Please try again.',
  async handle(req) {
    const query = parseCityQuery(queryParams(req).get('q'));
    if (!query) throw new HttpError(400, 'Enter a city name between 2 and 80 characters.');
    return { body: { locations: await searchLocations(query) }, cacheSeconds: PUBLIC_CACHE_SECONDS };
  }
});
