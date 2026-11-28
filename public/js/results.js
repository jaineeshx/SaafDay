import { category, formatHour, tripImpact, upcomingHours } from '../lib/planner.js';
import { $, node } from './dom.js';
import { cityLabel } from './city.js';

const MAX_FORECAST_ITEMS = 6;
const STALE_READING_MS = 3 * 60 * 60 * 1000;
const EPSILON = 0.0001;

export function isCompleteAir(air) {
  return Boolean(category(air.aqi)) && Number.isFinite(air.time) &&
    typeof air.timezone === 'string' && Array.isArray(air.hours);
}

export function freshnessMessage(air, now = Date.now()) {
  return now - air.time * 1000 > STALE_READING_MS
    ? 'This model reading is more than 3 hours old. Treat it cautiously and check official local guidance.'
    : 'Your plan is ready. Air quality can change, so check local guidance too.';
}

function formatModelTime(air) {
  try {
    return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: air.timezone }).format(air.time * 1000);
  } catch {
    return new Date(air.time * 1000).toUTCString();
  }
}

export function renderAir(city, air) {
  const airCategory = category(air.aqi);
  $('air-city').textContent = cityLabel(city);
  $('aqi').textContent = String(Math.round(air.aqi));
  $('aqi-label').textContent = airCategory.label;
  $('aqi-label').className = `air-label ${airCategory.tone}`;
  $('aqi-advice').textContent = airCategory.advice;
  $('pm25').textContent = Number.isFinite(air.pm25) ? `${air.pm25.toFixed(1)} µg/m³` : 'Unavailable';
  $('air-time').textContent = formatModelTime(air);
}

export function renderForecast(air) {
  const hours = upcomingHours(air.hours);
  $('forecast').replaceChildren();
  if (!hours.length) {
    $('forecast-note').textContent = 'The upcoming forecast is currently unavailable.';
    return;
  }
  const entries = hours.filter((_, index) => index % 2 === 0).slice(0, MAX_FORECAST_ITEMS).map((hour) => {
    const entry = node('div', undefined, 'forecast-item');
    entry.append(node('span', formatHour(hour.time, air.timezone)), node('strong', String(Math.round(hour.aqi))), node('small', 'US AQI'));
    return entry;
  });
  $('forecast').append(...entries);
  $('forecast-note').textContent = `Times shown in ${air.timezone}. Forecasts can change.`;
}

export function renderImpact(profile, alternative) {
  const comparison = tripImpact(profile.distance, profile.mode, alternative);
  if (!comparison) {
    $('impact-value').textContent = 'Unavailable';
    $('impact-description').textContent = 'Enter a valid trip distance to compare.';
    return;
  }
  const delta = comparison.difference;
  const direction = delta > EPSILON ? 'less' : delta < -EPSILON ? 'more' : 'difference in';
  $('impact-value').textContent = `${Math.abs(delta).toFixed(2)} kg CO₂e`;
  $('impact-description').textContent = `${direction} estimated emissions for one ${profile.distance} km trip. Baseline ${comparison.before.toFixed(2)} kg; alternative ${comparison.after.toFixed(2)} kg. Uses 2024 UK factors: average unknown-fuel car or motorbike with one occupant, or average local bus per passenger. Bus values are averages, not a prediction of the change to a bus service. Actual emissions vary by location and vehicle. Walking/cycling counts operational emissions only.`;
}
