/**
 * Typed, cached references to every element the app controls. Resolved once at startup so a
 * mismatch between markup and script fails loudly instead of silently doing nothing.
 */

/**
 * @template {HTMLElement} T
 * @param {string} id
 * @param {new () => T} type
 * @returns {T}
 */
function byId(id, type) {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`Expected #${id} to be a ${type.name}`);
  return element;
}

export const ui = Object.freeze({
  form: byId('profile-form', HTMLFormElement),
  city: byId('city', HTMLInputElement),
  searchCity: byId('search-city', HTMLButtonElement),
  cityStatus: byId('city-status', HTMLElement),
  cityResults: byId('city-results', HTMLUListElement),
  selectedCity: byId('selected-city', HTMLElement),
  mode: byId('mode', HTMLSelectElement),
  distance: byId('distance', HTMLInputElement),
  distanceError: byId('distance-error', HTMLElement),
  time: byId('time', HTMLSelectElement),
  children: byId('children', HTMLInputElement),
  purifier: byId('purifier', HTMLInputElement),
  flexible: byId('flexible', HTMLInputElement),
  buildPlan: byId('build-plan', HTMLButtonElement),
  resetProfile: byId('reset-profile', HTMLButtonElement),
  planStatus: byId('plan-status', HTMLElement),
  results: byId('results', HTMLElement),
  resultsTitle: byId('results-title', HTMLElement),
  dataAge: byId('data-age', HTMLElement),
  airCity: byId('air-city', HTMLElement),
  aqi: byId('aqi', HTMLElement),
  aqiLabel: byId('aqi-label', HTMLElement),
  aqiAdvice: byId('aqi-advice', HTMLElement),
  pm25: byId('pm25', HTMLElement),
  airTime: byId('air-time', HTMLElement),
  forecast: byId('forecast', HTMLOListElement),
  forecastNote: byId('forecast-note', HTMLElement),
  aiRank: byId('ai-rank', HTMLButtonElement),
  aiStatus: byId('ai-status', HTMLElement),
  choiceStatus: byId('choice-status', HTMLElement),
  actions: byId('actions', HTMLOListElement),
  alternative: byId('alternative', HTMLSelectElement),
  impactValue: byId('impact-value', HTMLElement),
  impactDescription: byId('impact-description', HTMLElement)
});

/**
 * Creates an element with optional text and class. Text is always set via `textContent`.
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} [text]
 * @param {string} [className]
 * @returns {HTMLElementTagNameMap[K]}
 */
export function el(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

/**
 * A purely decorative glyph that screen readers skip.
 * @param {string} text
 * @param {string} [className]
 */
export function decorative(text, className) {
  const span = el('span', text, className);
  span.setAttribute('aria-hidden', 'true');
  return span;
}
