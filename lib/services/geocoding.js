import { fetchJson } from '../http.js';

const ENDPOINT = 'https://geocoding-api.open-meteo.com/v1/search';
const asText = (value) => (typeof value === 'string' ? value : '');

/** Searches cities and returns only well-formed results. */
export async function searchLocations(query) {
  const url = new URL(ENDPOINT);
  url.search = new URLSearchParams({ name: query, count: '6', language: 'en', format: 'json' });
  const { results } = await fetchJson(url);
  if (results !== undefined && !Array.isArray(results)) throw new Error('Invalid location response');
  return (results || [])
    .filter((item) => typeof item.name === 'string' &&
      Number.isFinite(item.latitude) && Number.isFinite(item.longitude))
    .map((item) => ({
      name: item.name, region: asText(item.admin1), country: asText(item.country),
      latitude: item.latitude, longitude: item.longitude
    }));
}
