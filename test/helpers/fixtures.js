/** @type {import('../../shared/types.js').Profile} */
export const profile = Object.freeze({
  mode: 'car',
  distance: 5,
  time: 'morning',
  children: true,
  purifier: false,
  flexible: true
});

/** @type {import('../../shared/types.js').City} */
export const city = Object.freeze({ name: 'Delhi', region: 'Delhi', country: 'India', latitude: 28.65, longitude: 77.23 });

/** 2026-01-01T00:00:00Z */
export const NOW = Date.UTC(2026, 0, 1, 0);
export const NOW_S = NOW / 1000;
