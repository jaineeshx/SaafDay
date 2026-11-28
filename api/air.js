import { PUBLIC_CACHE_SECONDS } from '../lib/config.js';
import { HttpError } from '../lib/errors.js';
import { queryParams } from '../lib/http.js';
import { createRoute } from '../lib/route.js';
import { fetchAirQuality } from '../lib/services/airQuality.js';
import { parseCoordinates } from '../lib/validation.js';

/** GET /api/air?lat=<lat>&lon=<lon> → AirReading */
export default createRoute({
  method: 'GET',
  name: 'air',
  unavailableMessage: 'Air-quality data is unavailable. Please try again later.',
  async handle(req) {
    const params = queryParams(req);
    const coordinates = parseCoordinates(params.get('lat'), params.get('lon'));
    if (!coordinates) throw new HttpError(400, 'Valid latitude and longitude are required.');
    return { body: await fetchAirQuality(coordinates), cacheSeconds: PUBLIC_CACHE_SECONDS };
  }
});
