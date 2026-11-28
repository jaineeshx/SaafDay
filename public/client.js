import { makePlan, validateProfile } from './lib/planner.js';
import { fetchActionOrder, fetchAir, searchCities } from './js/api.js';
import { renderActions } from './js/actionCards.js';
import { cityLabel, validCity } from './js/city.js';
import { $, node } from './js/dom.js';
import { freshnessMessage, isCompleteAir, renderAir, renderForecast, renderImpact } from './js/results.js';
import { clearSaved, loadSaved, saveProfile } from './js/storage.js';

const MISSING_ORDER_RANK = 99;
let selectedCity = null;
let currentPlan = null;
let searchVersion = 0;
let planVersion = 0;
let searchController = null;
let planController = null;

const text = (id, value) => { $(id).textContent = value; };

function profileFromForm() {
  return validateProfile({
    mode: $('mode').value, distance: Number($('distance').value), time: $('time').value,
    children: $('children').checked, purifier: $('purifier').checked, flexible: $('flexible').checked
  });
}

function chooseCity(city) {
  selectedCity = city;
  text('selected-city', city ? `Selected: ${cityLabel(city)}` : '');
}

function clearCitySearch() {
  $('city-results').replaceChildren();
  text('city-status', '');
}

function restore() {
  try {
    const saved = loadSaved();
    if (!saved) return;
    chooseCity(saved.city);
    $('city').value = saved.city.name;
    for (const key of ['mode', 'distance', 'time']) $(key).value = saved.profile[key];
    for (const key of ['children', 'purifier', 'flexible']) $(key).checked = saved.profile[key];
  } catch {
    text('city-status', 'Saved preferences could not be read. You can enter them again.');
  }
}

function invalidatePlan() {
  planVersion++;
  if (currentPlan || $('build-plan').disabled) {
    currentPlan = null;
    $('results').hidden = true;
    $('build-plan').disabled = false;
    text('plan-status', 'Your details changed. Build a new plan to see updated recommendations.');
  }
}

function showCityOptions(cities) {
  text('city-status', cities.length ? 'Select your city below.' : 'No cities found. Try another spelling.');
  $('city-results').replaceChildren(...cities.map((city) => {
    const button = node('button', cityLabel(city), 'city-option');
    button.type = 'button';
    button.addEventListener('click', () => {
      chooseCity(city);
      $('city').value = city.name;
      clearCitySearch();
      $('mode').focus();
    });
    return button;
  }));
}

async function runCitySearch() {
  invalidatePlan();
  const version = ++searchVersion;
  searchController?.abort();
  searchController = new AbortController();
  const query = $('city').value.trim();
  $('city-results').replaceChildren();
  chooseCity(null);
  if (query.length < 2) {
    text('city-status', 'Enter at least two characters to search.');
    return;
  }
  text('city-status', 'Searching for cities…');
  try {
    const locations = await searchCities(query, searchController.signal);
    if (version === searchVersion) showCityOptions(locations.filter(validCity));
  } catch (error) {
    if (error.name !== 'AbortError' && version === searchVersion) text('city-status', error.message);
  }
}

function renderPlan(profile, city, air) {
  if (!isCompleteAir(air)) throw new Error('The air-quality service returned incomplete data.');
  const actions = makePlan(profile, air);
  currentPlan = { profile, air, actions, displayed: actions, choices: new Map() };
  text('choice-status', 'Choose, swap, or skip ideas. These choices last for this plan.');
  renderAir(city, air);
  renderForecast(air);
  renderActions(currentPlan);
  text('ai-status', 'Your plan is based on transparent rules. Gemini can optionally prioritize the standard actions.');
  $('alternative').value = profile.mode === 'transit' || profile.mode === 'walk' ? 'car' : 'transit';
  renderImpact(profile, $('alternative').value);
  $('results').hidden = false;
}

async function buildPlan(event) {
  event.preventDefault();
  const profile = profileFromForm();
  if (!validCity(selectedCity)) {
    text('plan-status', 'Please search for and select a city first.');
    $('city').focus();
    return;
  }
  if (!profile) {
    text('plan-status', 'Please enter a trip distance between 0 and 200 km.');
    return;
  }
  const city = { ...selectedCity };
  const version = ++planVersion;
  planController?.abort();
  planController = new AbortController();
  $('build-plan').disabled = true;
  text('plan-status', 'Checking the latest air forecast…');
  try {
    const air = await fetchAir(city, planController.signal);
    if (version !== planVersion) return;
    renderPlan(profile, city, air);
    const message = freshnessMessage(air);
    text('plan-status', message);
    text('data-age', message);
    try {
      saveProfile(profile, city);
    } catch {
      text('plan-status', 'Your plan is ready, but your browser could not save your preferences.');
    }
    $('results-title').focus({ preventScroll: true });
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    if (error.name !== 'AbortError' && version === planVersion) {
      $('results').hidden = true;
      currentPlan = null;
      text('plan-status', error.message);
    }
  } finally {
    if (version === planVersion) $('build-plan').disabled = false;
  }
}

async function prioritizeWithAi() {
  if (!currentPlan) return;
  const plan = currentPlan;
  $('ai-rank').disabled = true;
  text('ai-status', 'Asking Gemini to prioritize your plan…');
  try {
    const order = await fetchActionOrder(plan.profile, plan.air.aqi);
    if (currentPlan !== plan) return;
    const rank = new Map(order.map((id, index) => [id, index]));
    plan.displayed = [...plan.actions].sort((a, b) =>
      (rank.get(a.id) ?? MISSING_ORDER_RANK) - (rank.get(b.id) ?? MISSING_ORDER_RANK));
    renderActions(plan);
    text('ai-status', 'Prioritized with Gemini. Recommendations are generated by SaafDay’s rules, not by the model.');
  } catch (error) {
    if (currentPlan === plan) text('ai-status', error.message);
  } finally {
    $('ai-rank').disabled = false;
  }
}

function resetProfile() {
  planVersion++;
  searchVersion++;
  $('profile-form').reset();
  chooseCity(null);
  currentPlan = null;
  $('build-plan').disabled = false;
  clearCitySearch();
  text('plan-status', 'Your details have been reset.');
  $('results').hidden = true;
  try {
    clearSaved();
  } catch {
    text('plan-status', 'Could not remove saved details from this browser.');
  }
  $('city').focus();
}

$('profile-form').addEventListener('input', invalidatePlan);
$('profile-form').addEventListener('change', invalidatePlan);
$('profile-form').addEventListener('submit', buildPlan);
$('city').addEventListener('input', () => {
  chooseCity(null);
  searchVersion++;
  clearCitySearch();
});
$('city').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !selectedCity) {
    event.preventDefault();
    $('search-city').click();
  }
});
$('search-city').addEventListener('click', runCitySearch);
$('ai-rank').addEventListener('click', prioritizeWithAi);
$('alternative').addEventListener('change', () => {
  if (currentPlan) renderImpact(currentPlan.profile, $('alternative').value);
});
$('reset-profile').addEventListener('click', resetProfile);

restore();
