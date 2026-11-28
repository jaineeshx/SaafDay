import { category, formatHour, makePlan, tripImpact, validateProfile } from './lib/planner.js';

const $ = (id) => document.getElementById(id);
const storageKey = 'saafday-profile-v1';
let selectedCity = null;
let currentPlan = null;
let searchVersion = 0;
let planVersion = 0;
let searchController = null;
let planController = null;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function profileFromForm() {
  return validateProfile({
    mode: $('mode').value, distance: Number($('distance').value), time: $('time').value,
    children: $('children').checked, purifier: $('purifier').checked, flexible: $('flexible').checked
  });
}

function cityLabel(city) {
  return [...new Set([city.name, city.region, city.country].filter(Boolean))].join(', ');
}

function validCity(city) {
  return city && typeof city.name === 'string' && city.name.length <= 100 &&
    typeof city.region === 'string' && typeof city.country === 'string' &&
    Number.isFinite(city.latitude) && Math.abs(city.latitude) <= 90 &&
    Number.isFinite(city.longitude) && Math.abs(city.longitude) <= 180;
}

async function getJson(url, options) {
  const response = await fetch(url, options);
  let data;
  try { data = await response.json(); } catch { throw new Error('The server returned an invalid response.'); }
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}

function save(profile) {
  try {
    localStorage.setItem(storageKey, JSON.stringify({ profile, city: selectedCity }));
  } catch {
    $('plan-status').textContent = 'Your plan is ready, but your browser could not save your preferences.';
  }
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    const profile = validateProfile(saved?.profile);
    if (!profile || !validCity(saved?.city)) return;
    selectedCity = saved.city;
    $('city').value = selectedCity.name;
    $('selected-city').textContent = `Selected: ${cityLabel(selectedCity)}`;
    for (const key of ['mode', 'distance', 'time']) $(key).value = profile[key];
    for (const key of ['children', 'purifier', 'flexible']) $(key).checked = profile[key];
  } catch {
    $('city-status').textContent = 'Saved preferences could not be read. You can enter them again.';
  }
}

function invalidatePlan() {
  planVersion++;
  if (currentPlan || $('build-plan').disabled) {
    currentPlan = null;
    $('results').hidden = true;
    $('build-plan').disabled = false;
    $('plan-status').textContent = 'Your details changed. Build a new plan to see updated recommendations.';
  }
}

$('profile-form').addEventListener('input', invalidatePlan);
$('profile-form').addEventListener('change', invalidatePlan);

$('city').addEventListener('input', () => {
  selectedCity = null;
  searchVersion++;
  $('selected-city').textContent = '';
  $('city-results').replaceChildren();
  $('city-status').textContent = '';
});

$('city').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !selectedCity) {
    event.preventDefault();
    $('search-city').click();
  }
});

$('search-city').addEventListener('click', async () => {
  invalidatePlan();
  const version = ++searchVersion;
  searchController?.abort();
  searchController = new AbortController();
  const query = $('city').value.trim();
  $('city-results').replaceChildren();
  selectedCity = null;
  $('selected-city').textContent = '';
  if (query.length < 2) {
    $('city-status').textContent = 'Enter at least two characters to search.';
    return;
  }
  $('city-status').textContent = 'Searching for cities…';
  try {
    const data = await getJson(`/api/locations?q=${encodeURIComponent(query)}`, { signal: searchController.signal });
    if (version !== searchVersion) return;
    if (!Array.isArray(data.locations)) throw new Error('City search returned invalid results.');
    const cities = data.locations.filter(validCity);
    $('city-status').textContent = cities.length ? 'Select your city below.' : 'No cities found. Try another spelling.';
    for (const city of cities) {
      const button = node('button', cityLabel(city), 'city-option');
      button.type = 'button';
      button.addEventListener('click', () => {
        selectedCity = city;
        $('city').value = city.name;
        $('selected-city').textContent = `Selected: ${cityLabel(city)}`;
        $('city-results').replaceChildren();
        $('city-status').textContent = '';
        $('mode').focus();
      });
      $('city-results').append(button);
    }
  } catch (error) {
    if (error.name !== 'AbortError' && version === searchVersion) $('city-status').textContent = error.message;
  }
});

function displayActions(actions, focus) {
  const container = $('actions');
  container.replaceChildren();
  actions.forEach((action, index) => {
    const choice = currentPlan.choices.get(action.id) || { alternate: false, state: 'none' };
    const content = choice.alternate ? action.alternate : action;
    const card = node('article', undefined, 'action-card panel');
    card.dataset.actionId = action.id;
    if (choice.state === 'skipped') card.classList.add('action-skipped');
    const top = node('div', undefined, 'action-top');
    top.append(node('span', `0${index + 1} / ${action.category}`, 'eyebrow'), node('span', '↗', 'action-arrow'));
    const title = node('h4', content.title);
    const description = node('p', content.description);
    const why = node('p', content.why, 'action-why');
    const tag = node('span', action.tag, 'action-tag');
    const controls = node('div', undefined, 'action-controls');
    const planned = node('button', choice.state === 'planned' ? 'Added to my day ✓' : 'Add to my day');
    planned.type = 'button';
    planned.dataset.control = 'planned';
    planned.setAttribute('aria-pressed', String(choice.state === 'planned'));
    planned.setAttribute('aria-label', `${choice.state === 'planned' ? 'Remove' : 'Add'} ${content.title}`);
    planned.addEventListener('click', () => {
      choice.state = choice.state === 'planned' ? 'none' : 'planned';
      currentPlan.choices.set(action.id, choice);
      displayActions(currentPlan.displayed, { id: action.id, control: 'planned' });
      $('choice-status').textContent = choice.state === 'planned' ? `${content.title} added to your day.` : `${content.title} removed from your day.`;
    });
    const alternate = node('button', choice.alternate ? 'Original idea' : 'Try another idea');
    alternate.type = 'button';
    alternate.dataset.control = 'alternate';
    alternate.setAttribute('aria-pressed', String(choice.alternate));
    alternate.setAttribute('aria-label', `${choice.alternate ? 'Show original idea for' : 'Try another idea for'} ${action.category.toLowerCase()}`);
    alternate.addEventListener('click', () => {
      choice.alternate = !choice.alternate;
      choice.state = 'none';
      currentPlan.choices.set(action.id, choice);
      displayActions(currentPlan.displayed, { id: action.id, control: 'alternate' });
      $('choice-status').textContent = `Showing ${choice.alternate ? action.alternate.title : action.title}.`;
    });
    const skip = node('button', choice.state === 'skipped' ? 'Undo skip' : 'Skip');
    skip.type = 'button';
    skip.dataset.control = 'skip';
    skip.setAttribute('aria-pressed', String(choice.state === 'skipped'));
    skip.setAttribute('aria-label', `${choice.state === 'skipped' ? 'Restore' : 'Skip'} ${content.title}`);
    skip.addEventListener('click', () => {
      choice.state = choice.state === 'skipped' ? 'none' : 'skipped';
      currentPlan.choices.set(action.id, choice);
      displayActions(currentPlan.displayed, { id: action.id, control: 'skip' });
      $('choice-status').textContent = choice.state === 'skipped' ? `${content.title} skipped.` : `${content.title} restored.`;
    });
    controls.append(planned, alternate, skip);
    card.append(top, title, description, why, tag, controls);
    container.append(card);
  });
  if (focus) {
    const card = [...container.children].find((item) => item.dataset.actionId === focus.id);
    card?.querySelector(`[data-control="${focus.control}"]`)?.focus();
  }
}

function renderForecast(air) {
  const forecast = $('forecast');
  forecast.replaceChildren();
  const hours = air.hours.filter((hour) =>
    Number.isFinite(hour.time) && hour.time * 1000 >= Date.now() &&
    hour.time * 1000 <= Date.now() + 12 * 60 * 60 * 1000 && Number.isFinite(hour.aqi) && hour.aqi >= 0);
  if (!hours.length) {
    $('forecast-note').textContent = 'The upcoming forecast is currently unavailable.';
    return;
  }
  for (const hour of hours.filter((_, index) => index % 2 === 0).slice(0, 6)) {
    const entry = node('div', undefined, 'forecast-item');
    entry.append(node('span', formatHour(hour.time, air.timezone)), node('strong', String(Math.round(hour.aqi))), node('small', 'US AQI'));
    forecast.append(entry);
  }
  $('forecast-note').textContent = `Times shown in ${air.timezone}. Forecasts can change.`;
}

function updateImpact() {
  if (!currentPlan) return;
  const { profile } = currentPlan;
  const comparison = tripImpact(profile.distance, profile.mode, $('alternative').value);
  if (!comparison) {
    $('impact-value').textContent = 'Unavailable';
    $('impact-description').textContent = 'Enter a valid trip distance to compare.';
    return;
  }
  const delta = comparison.difference;
  $('impact-value').textContent = `${Math.abs(delta).toFixed(2)} kg CO₂e`;
  $('impact-description').textContent = `${delta > 0.0001 ? 'less' : delta < -0.0001 ? 'more' : 'difference in'} estimated emissions for one ${profile.distance} km trip. Baseline ${comparison.before.toFixed(2)} kg; alternative ${comparison.after.toFixed(2)} kg. Uses 2024 UK factors: average unknown-fuel car or motorbike with one occupant, or average local bus per passenger. Bus values are averages, not a prediction of the change to a bus service. Actual emissions vary by location and vehicle. Walking/cycling counts operational emissions only.`;
}

function renderPlan(profile, city, air) {
  const airCategory = category(air.aqi);
  if (!airCategory || !Number.isFinite(air.time) || typeof air.timezone !== 'string' || !Array.isArray(air.hours)) {
    throw new Error('The air-quality service returned incomplete data.');
  }
  const actions = makePlan(profile, air);
  currentPlan = { profile, air, actions, displayed: actions, choices: new Map() };
  $('choice-status').textContent = 'Choose, swap, or skip ideas. These choices last for this plan.';
  $('air-city').textContent = cityLabel(city);
  $('aqi').textContent = String(Math.round(air.aqi));
  $('aqi-label').textContent = airCategory.label;
  $('aqi-label').className = `air-label ${airCategory.tone}`;
  $('aqi-advice').textContent = airCategory.advice;
  $('pm25').textContent = Number.isFinite(air.pm25) ? `${air.pm25.toFixed(1)} µg/m³` : 'Unavailable';
  try {
    $('air-time').textContent = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: air.timezone }).format(air.time * 1000);
  } catch {
    $('air-time').textContent = new Date(air.time * 1000).toUTCString();
  }
  renderForecast(air);
  displayActions(actions);
  $('ai-status').textContent = 'Your plan is based on transparent rules. Gemini can optionally prioritize the standard actions.';
  $('alternative').value = profile.mode === 'transit' || profile.mode === 'walk' ? 'car' : 'transit';
  updateImpact();
  $('results').hidden = false;
}

$('profile-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const profile = profileFromForm();
  if (!validCity(selectedCity)) {
    $('plan-status').textContent = 'Please search for and select a city first.';
    $('city').focus();
    return;
  }
  if (!profile) {
    $('plan-status').textContent = 'Please enter a trip distance between 0 and 200 km.';
    return;
  }
  const city = { ...selectedCity };
  const version = ++planVersion;
  planController?.abort();
  planController = new AbortController();
  $('build-plan').disabled = true;
  $('plan-status').textContent = 'Checking the latest air forecast…';
  try {
    const air = await getJson(`/api/air?lat=${encodeURIComponent(city.latitude)}&lon=${encodeURIComponent(city.longitude)}`, { signal: planController.signal });
    if (version !== planVersion) return;
    renderPlan(profile, city, air);
    const age = Date.now() - air.time * 1000;
    const message = age > 3 * 60 * 60 * 1000
      ? 'This model reading is more than 3 hours old. Treat it cautiously and check official local guidance.'
      : 'Your plan is ready. Air quality can change, so check local guidance too.';
    $('plan-status').textContent = message;
    $('data-age').textContent = message;
    save(profile);
    $('results-title').focus({ preventScroll: true });
    $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    if (error.name !== 'AbortError' && version === planVersion) {
      $('results').hidden = true;
      currentPlan = null;
      $('plan-status').textContent = error.message;
    }
  } finally {
    if (version === planVersion) $('build-plan').disabled = false;
  }
});

$('ai-rank').addEventListener('click', async () => {
  if (!currentPlan) return;
  const plan = currentPlan;
  $('ai-rank').disabled = true;
  $('ai-status').textContent = 'Asking Gemini to prioritize your plan…';
  try {
    const data = await getJson('/api/explain', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile: plan.profile, aqi: plan.air.aqi })
    });
    if (currentPlan !== plan) return;
    if (!Array.isArray(data.order) || !data.order.every((id) => typeof id === 'string')) throw new Error('AI returned an invalid response. Your standard plan remains available.');
    const rank = new Map(data.order.map((id, index) => [id, index]));
    const sorted = [...plan.actions].sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99));
    plan.displayed = sorted;
    displayActions(sorted);
    $('ai-status').textContent = 'Prioritized with Gemini. Recommendations are generated by SaafDay’s rules, not by the model.';
  } catch (error) {
    if (currentPlan === plan) $('ai-status').textContent = error.message;
  } finally {
    $('ai-rank').disabled = false;
  }
});

$('alternative').addEventListener('change', updateImpact);
$('reset-profile').addEventListener('click', () => {
  planVersion++;
  searchVersion++;
  $('profile-form').reset();
  selectedCity = null;
  currentPlan = null;
  $('build-plan').disabled = false;
  $('city-results').replaceChildren();
  $('selected-city').textContent = '';
  $('city-status').textContent = '';
  $('plan-status').textContent = 'Your details have been reset.';
  $('results').hidden = true;
  try { localStorage.removeItem(storageKey); } catch { $('plan-status').textContent = 'Could not remove saved details from this browser.'; }
  $('city').focus();
});

restore();
