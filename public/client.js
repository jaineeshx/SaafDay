/** @import { Action, ActionId, AirReading, City, Profile, TravelMode } from './shared/types.js' */
/** @import { Choice } from './js/choices.js' */
import { makePlan } from './shared/actions.js';
import { MODES, validateProfile } from './shared/profile.js';
import { renderActions } from './js/actionCards.js';
import { fetchActionOrder, fetchAir, searchCities } from './js/api.js';
import { cityLabel, validCity } from './js/city.js';
import { el, ui } from './js/elements.js';
import { createLatestRequest, isAbortError } from './js/latestRequest.js';
import { MESSAGES } from './js/messages.js';
import { defaultAlternative, freshnessMessage, isCompleteAir, orderActions } from './js/plan.js';
import { renderAir, renderForecast, renderImpact } from './js/results.js';
import { clearSaved, loadSaved, saveProfile } from './js/storage.js';

/**
 * @typedef {object} Plan
 * @property {Profile} profile
 * @property {AirReading} air
 * @property {Action[]} actions Rule order.
 * @property {Action[]} displayed Current display order.
 * @property {Map<ActionId, Choice>} choices
 */

/** @type {{ city: City | null, plan: Plan | null }} */
const state = { city: null, plan: null };
const citySearch = createLatestRequest();
const planRequest = createLatestRequest();
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

/** @param {string} value */
const isMode = (value) => /** @type {readonly string[]} */ (MODES).includes(value);

/** @returns {Profile | null} */
function profileFromForm() {
  return validateProfile({
    mode: ui.mode.value,
    distance: ui.distance.value.trim() === '' ? NaN : Number(ui.distance.value),
    time: ui.time.value,
    children: ui.children.checked,
    purifier: ui.purifier.checked,
    flexible: ui.flexible.checked
  });
}

/** @param {boolean} invalid */
function setDistanceInvalid(invalid) {
  ui.distance.setAttribute('aria-invalid', String(invalid));
  ui.distanceError.hidden = !invalid;
}

/** @param {City | null} city */
function chooseCity(city) {
  state.city = city;
  ui.selectedCity.textContent = city ? `Selected: ${cityLabel(city)}` : '';
}

function clearCityResults() {
  ui.cityResults.replaceChildren();
  ui.cityStatus.textContent = '';
}

/** @param {boolean} visible */
function showResults(visible) {
  ui.results.hidden = !visible;
  if (!visible) state.plan = null;
}

function restoreSaved() {
  try {
    const saved = loadSaved();
    if (!saved) return;
    chooseCity(saved.city);
    ui.city.value = saved.city.name;
    ui.mode.value = saved.profile.mode;
    ui.distance.value = String(saved.profile.distance);
    ui.time.value = saved.profile.time;
    ui.children.checked = saved.profile.children;
    ui.purifier.checked = saved.profile.purifier;
    ui.flexible.checked = saved.profile.flexible;
  } catch {
    ui.cityStatus.textContent = MESSAGES.restoreFailed;
  }
}

/** Any edit makes the current plan stale: cancel pending work and hide old results. */
function invalidatePlan() {
  const pending = ui.buildPlan.disabled;
  planRequest.cancel();
  setDistanceInvalid(false);
  if (state.plan || pending) {
    showResults(false);
    ui.buildPlan.disabled = false;
    ui.form.removeAttribute('aria-busy');
    ui.planStatus.textContent = MESSAGES.detailsChanged;
  }
}

/** @param {City[]} cities */
function showCityOptions(cities) {
  ui.cityStatus.textContent = cities.length ? MESSAGES.selectCity : MESSAGES.noCities;
  ui.cityResults.replaceChildren(
    ...cities.map((city) => {
      const button = el('button', cityLabel(city), 'city-option');
      button.type = 'button';
      button.addEventListener('click', () => {
        chooseCity(city);
        ui.city.value = city.name;
        clearCityResults();
        ui.mode.focus();
      });
      const item = el('li');
      item.append(button);
      return item;
    })
  );
}

async function runCitySearch() {
  invalidatePlan();
  const query = ui.city.value.trim();
  clearCityResults();
  chooseCity(null);
  if (query.length < 2) {
    citySearch.cancel();
    ui.cityStatus.textContent = MESSAGES.searchTooShort;
    return;
  }
  const request = citySearch.start();
  ui.cityStatus.textContent = MESSAGES.searching;
  try {
    const candidates = await searchCities(query, request.signal);
    if (request.isCurrent()) showCityOptions(candidates.filter(validCity));
  } catch (error) {
    if (!isAbortError(error) && request.isCurrent()) ui.cityStatus.textContent = /** @type {Error} */ (error).message;
  }
}

/**
 * @param {Profile} profile
 * @param {City} city
 * @param {AirReading} air
 */
function renderPlan(profile, city, air) {
  const actions = makePlan(profile, air);
  state.plan = { profile, air, actions, displayed: actions, choices: new Map() };
  renderAir(city, air);
  renderForecast(air);
  renderActions(state.plan);
  ui.choiceStatus.textContent = MESSAGES.choicesIntro;
  ui.aiStatus.textContent = MESSAGES.aiIntro;
  ui.alternative.value = defaultAlternative(profile.mode);
  renderImpact(profile, defaultAlternative(profile.mode));
  showResults(true);
}

function revealResults() {
  ui.resultsTitle.focus({ preventScroll: true });
  ui.results.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
}

/** @param {SubmitEvent} event */
async function buildPlan(event) {
  event.preventDefault();
  const city = state.city;
  if (!validCity(city)) {
    ui.planStatus.textContent = MESSAGES.cityRequired;
    ui.city.focus();
    return;
  }
  const profile = profileFromForm();
  if (!profile) {
    setDistanceInvalid(true);
    ui.planStatus.textContent = MESSAGES.distanceInvalid;
    ui.distance.focus();
    return;
  }
  const request = planRequest.start();
  ui.buildPlan.disabled = true;
  ui.form.setAttribute('aria-busy', 'true');
  ui.planStatus.textContent = MESSAGES.checkingAir;
  try {
    const air = await fetchAir(city, request.signal);
    if (!request.isCurrent()) return;
    if (!isCompleteAir(air)) throw new Error(MESSAGES.incompleteAir);
    renderPlan(profile, city, air);
    const freshness = freshnessMessage(air);
    ui.planStatus.textContent = freshness;
    ui.dataAge.textContent = freshness;
    try {
      saveProfile(profile, city);
    } catch {
      ui.planStatus.textContent = MESSAGES.saveFailed;
    }
    revealResults();
  } catch (error) {
    if (isAbortError(error) || !request.isCurrent()) return;
    showResults(false);
    ui.planStatus.textContent = /** @type {Error} */ (error).message;
  } finally {
    if (request.isCurrent()) {
      ui.buildPlan.disabled = false;
      ui.form.removeAttribute('aria-busy');
    }
  }
}

async function prioritizeWithAi() {
  const plan = state.plan;
  if (!plan) return;
  ui.aiRank.disabled = true;
  ui.aiStatus.textContent = MESSAGES.aiWorking;
  try {
    const order = await fetchActionOrder(plan.profile, plan.air.aqi);
    if (state.plan !== plan) return;
    plan.displayed = orderActions(plan.actions, order);
    renderActions(plan);
    ui.aiStatus.textContent = MESSAGES.aiDone;
  } catch (error) {
    if (state.plan === plan) ui.aiStatus.textContent = /** @type {Error} */ (error).message;
  } finally {
    ui.aiRank.disabled = false;
  }
}

function resetProfile() {
  planRequest.cancel();
  citySearch.cancel();
  ui.form.reset();
  ui.form.removeAttribute('aria-busy');
  setDistanceInvalid(false);
  chooseCity(null);
  showResults(false);
  ui.buildPlan.disabled = false;
  clearCityResults();
  ui.planStatus.textContent = MESSAGES.reset;
  try {
    clearSaved();
  } catch {
    ui.planStatus.textContent = MESSAGES.resetStorageFailed;
  }
  ui.city.focus();
}

ui.form.addEventListener('input', invalidatePlan);
ui.form.addEventListener('change', invalidatePlan);
ui.form.addEventListener('submit', buildPlan);
ui.city.addEventListener('input', () => {
  citySearch.cancel();
  chooseCity(null);
  clearCityResults();
});
ui.city.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !state.city) {
    event.preventDefault();
    void runCitySearch();
  }
});
ui.searchCity.addEventListener('click', runCitySearch);
ui.aiRank.addEventListener('click', prioritizeWithAi);
ui.alternative.addEventListener('change', () => {
  const value = ui.alternative.value;
  if (state.plan && isMode(value)) renderImpact(state.plan.profile, /** @type {TravelMode} */ (value));
});
ui.resetProfile.addEventListener('click', resetProfile);

restoreSaved();
