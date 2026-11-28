/** @import { City, Profile } from '../shared/types.js' */
import { validateProfile } from '../shared/profile.js';
import { validCity } from './city.js';

export const STORAGE_KEY = 'saafday-profile-v1';

/** @typedef {Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>} KeyValueStore */

/**
 * Returns saved preferences, or null if absent or invalid.
 * @param {KeyValueStore} [storage]
 * @returns {{ profile: Profile, city: City } | null}
 * @throws When storage is unavailable or holds malformed JSON.
 */
export function loadSaved(storage = localStorage) {
  const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null');
  const profile = validateProfile(saved?.profile);
  return profile && validCity(saved?.city) ? { profile, city: saved.city } : null;
}

/**
 * @param {Profile} profile
 * @param {City} city
 * @param {KeyValueStore} [storage]
 */
export function saveProfile(profile, city, storage = localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify({ profile, city }));
}

/** @param {KeyValueStore} [storage] */
export function clearSaved(storage = localStorage) {
  storage.removeItem(STORAGE_KEY);
}
