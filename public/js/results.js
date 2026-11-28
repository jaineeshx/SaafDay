/** @import { AirReading, City, Profile, TravelMode } from '../shared/types.js' */
import { category } from '../shared/aqi.js';
import { cityLabel } from './city.js';
import { el, ui } from './elements.js';
import { MESSAGES } from './messages.js';
import { describeImpact, forecastEntries, formatModelTime } from './plan.js';

/**
 * @param {City} city
 * @param {AirReading} air
 */
export function renderAir(city, air) {
  const band = category(air.aqi);
  ui.airCity.textContent = cityLabel(city);
  ui.aqi.textContent = String(Math.round(air.aqi));
  ui.aqiLabel.textContent = band?.label ?? '';
  ui.aqiLabel.className = `air-label ${band?.tone ?? ''}`;
  ui.aqiAdvice.textContent = band?.advice ?? '';
  ui.pm25.textContent = air.pm25 === null ? 'Unavailable' : `${air.pm25.toFixed(1)} µg/m³`;
  ui.airTime.textContent = formatModelTime(air);
}

/** @param {AirReading} air */
export function renderForecast(air) {
  const entries = forecastEntries(air);
  ui.forecast.replaceChildren(
    ...entries.map(({ label, aqi }) => {
      const item = el('li', undefined, 'forecast-item');
      item.append(el('span', label), el('strong', String(aqi)), el('small', 'US AQI'));
      return item;
    })
  );
  ui.forecastNote.textContent = entries.length
    ? `Times shown in ${air.timezone}. Forecasts can change.`
    : MESSAGES.forecastUnavailable;
}

/**
 * @param {Profile} profile
 * @param {TravelMode} alternative
 */
export function renderImpact(profile, alternative) {
  const { value, description } = describeImpact(profile, alternative);
  ui.impactValue.textContent = value;
  ui.impactDescription.textContent = description;
}
