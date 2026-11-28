/** @import { ActionId, AirReading, City, Profile } from '../shared/types.js' */
import { MESSAGES } from './messages.js';

/**
 * Fetches JSON and turns error responses into an Error carrying the server's safe message.
 * @param {string} url
 * @param {RequestInit} [options]
 * @returns {Promise<any>}
 */
async function getJson(url, options) {
  const response = await fetch(url, options);
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error(MESSAGES.invalidServerResponse);
  }
  if (!response.ok) throw new Error(typeof data?.error === 'string' ? data.error : MESSAGES.genericError);
  return data;
}

/**
 * @param {string} query
 * @param {AbortSignal} [signal]
 * @returns {Promise<unknown[]>} Unvalidated city candidates.
 */
export async function searchCities(query, signal) {
  const data = await getJson(`/api/locations?${new URLSearchParams({ q: query })}`, { signal });
  if (!Array.isArray(data.locations)) throw new Error(MESSAGES.invalidCities);
  return data.locations;
}

/**
 * @param {Pick<City, 'latitude' | 'longitude'>} city
 * @param {AbortSignal} [signal]
 * @returns {Promise<AirReading>}
 */
export function fetchAir({ latitude, longitude }, signal) {
  const query = new URLSearchParams({ lat: String(latitude), lon: String(longitude) });
  return getJson(`/api/air?${query}`, { signal });
}

/**
 * @param {Profile} profile
 * @param {number} aqi
 * @returns {Promise<ActionId[]>}
 */
export async function fetchActionOrder(profile, aqi) {
  const data = await getJson('/api/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile, aqi })
  });
  if (!Array.isArray(data.order) || !data.order.every((/** @type {unknown} */ id) => typeof id === 'string')) {
    throw new Error(MESSAGES.aiInvalid);
  }
  return data.order;
}
