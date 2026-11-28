import { validateProfile } from '../lib/planner.js';
import { validCity } from './city.js';

export const STORAGE_KEY = 'saafday-profile-v1';

/** Returns the saved { profile, city } or null if absent or invalid. Throws if storage is unreadable. */
export function loadSaved(storage = localStorage) {
  const saved = JSON.parse(storage.getItem(STORAGE_KEY));
  const profile = validateProfile(saved?.profile);
  return profile && validCity(saved?.city) ? { profile, city: saved.city } : null;
}

export function saveProfile(profile, city, storage = localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify({ profile, city }));
}

export function clearSaved(storage = localStorage) {
  storage.removeItem(STORAGE_KEY);
}
