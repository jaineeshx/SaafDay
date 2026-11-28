/** @import { Action, ActionContent, ActionId, AirReading, Profile } from './types.js' */
import { category } from './aqi.js';
import { bestForecast, formatHour } from './forecast.js';
import { validateProfile } from './profile.js';

const HIGH_AQI = 100;
const SEVERE_AQI = 200;
/** Minimum AQI improvement before suggesting a different time. */
const MEANINGFUL_IMPROVEMENT = 10;

const MASK_ADVICE =
  'If an essential trip is unavoidable, consider a well-fitting particulate mask (such as N95/FFP2).';
const NO_VENT_BLOCKING = 'Never block combustion-appliance ventilation.';

/** @typedef {Omit<Action, 'alternate'>} BaseAction */

/**
 * @param {Profile} profile
 * @param {number} aqi
 * @returns {BaseAction}
 */
function outdoorAction(profile, aqi) {
  const base = /** @type {const} */ ({ id: 'outside', category: 'OUTDOOR TIME' });
  if (aqi > SEVERE_AQI) {
    const routine = profile.children
      ? `keep children's ${profile.time} play indoors and avoid strenuous outdoor activity.`
      : `move ${profile.time} exercise and non-essential errands indoors.`;
    return {
      ...base,
      title: 'Move routines indoors',
      description: `Severe pollution: ${routine} ${MASK_ADVICE}`,
      why: 'During severe smog, reducing time and exertion outdoors lowers exposure; follow local emergency guidance.',
      tag: 'Severe smog'
    };
  }
  if (aqi > HIGH_AQI) {
    const activity = profile.children
      ? 'Consider shorter outdoor play and lower-intensity activities'
      : 'Consider shortening strenuous outdoor activities';
    return {
      ...base,
      title: 'Make outdoor time gentler',
      description: `${activity} during your usual ${profile.time} outings when pollution is high.`,
      why: 'Less time breathing hard outdoors can reduce exposure; the effect cannot be quantified from AQI alone.',
      tag: 'Exposure awareness'
    };
  }
  return {
    ...base,
    title: 'Check before heading out',
    description: 'Conditions can change. Check the latest local guidance before a long outdoor activity.',
    why: 'A regional forecast is useful for planning but may miss pollution on your street.',
    tag: 'Exposure awareness'
  };
}

/**
 * @param {Profile} profile
 * @param {number} aqi
 * @returns {BaseAction}
 */
function homeAction(profile, aqi) {
  const advice = profile.purifier
    ? 'Run your purifier in the room you use most, with doors and windows closed when outdoor pollution is high. Follow the filter instructions.'
    : 'Avoid incense and indoor smoking. Use kitchen exhaust while cooking, and avoid opening windows during the worst outdoor pollution.';
  const severeTips =
    aqi > SEVERE_AQI
      ? ' Seal noticeable window or door drafts, damp-mop instead of dry-sweeping so dust stays settled, and keep one closed room as your cleanest indoor space.'
      : '';
  return {
    id: 'home',
    category: 'INDOOR AIR',
    title: profile.purifier ? 'Make your purifier count' : 'Keep indoor sources low',
    description: advice + severeTips,
    why: `Indoor sources add particles; ventilation still matters, especially when cooking. ${NO_VENT_BLOCKING}`,
    tag: 'At home'
  };
}

/**
 * @param {Profile} profile
 * @returns {BaseAction}
 */
function travelAction(profile) {
  const base = /** @type {const} */ ({ id: 'travel', category: 'GETTING AROUND', tag: 'Lower emissions' });
  if (profile.mode === 'car' || profile.mode === 'motorcycle') {
    return {
      ...base,
      title: 'Rethink one trip',
      description:
        'If feasible, combine errands or try public transport for a trip. Check local air conditions before choosing to walk or cycle.',
      why: 'Fewer vehicle trips can reduce tailpipe emissions. Exposure depends on the route and conditions.'
    };
  }
  return {
    ...base,
    title: 'Keep your route flexible',
    description:
      'Your routine already avoids a private motor vehicle. Consider quieter routes and check air conditions before walking or cycling.',
    why: 'Traffic and proximity to pollution sources can affect exposure; individual exposure is not measured here.'
  };
}

/** @type {Readonly<Record<ActionId, Readonly<ActionContent>>>} */
const ALTERNATES = Object.freeze({
  outside: Object.freeze({
    title: 'Plan an indoor alternative',
    description:
      'If outdoor conditions or your local guidance make an outing unsuitable, consider an indoor activity and check conditions again later.',
    why: 'Choosing whether to go outside depends on local conditions and individual needs, not the forecast alone.'
  }),
  home: Object.freeze({
    title: 'Reduce indoor smoke',
    description:
      'Avoid indoor smoking, incense and candles. Use kitchen exhaust while cooking, and follow any local guidance on ventilation.',
    why: `Indoor activities can add particles even when windows are closed. ${NO_VENT_BLOCKING}`
  }),
  travel: Object.freeze({
    title: 'Combine your errands',
    description:
      'Consider combining necessary trips, if practical, while checking local air conditions before choosing your route or mode.',
    why: 'Combining motor-vehicle trips can reduce distance travelled; exposure depends on your route and conditions.'
  })
});

/**
 * Builds the rule-based plan: one outdoor, one indoor and one travel action, each with a
 * swap-in alternate. Text comes only from these rules, never from a model.
 * @param {Profile} profile
 * @param {Pick<AirReading, 'aqi'> & Partial<Pick<AirReading, 'timezone' | 'hours'>>} air
 * @param {number} [now] Epoch milliseconds.
 * @returns {Action[]}
 * @throws {Error} When the profile or AQI is invalid.
 */
export function makePlan(profile, air, now = Date.now()) {
  if (!validateProfile(profile) || !category(air?.aqi)) throw new Error('Invalid plan inputs');
  const outdoor = outdoorAction(profile, air.aqi);
  const best = bestForecast(air.hours ?? [], now);
  if (profile.flexible && best && best.aqi < air.aqi - MEANINGFUL_IMPROVEMENT) {
    outdoor.description += ` The lowest forecast in the next 12 hours is around ${formatHour(best.time, air.timezone)} (US AQI ${Math.round(best.aqi)}); consider shifting errands if practical.`;
    outdoor.why += ' A lower forecast does not guarantee safe air.';
  }
  return [outdoor, homeAction(profile, air.aqi), travelAction(profile)].map((action) => ({
    ...action,
    alternate: { ...ALTERNATES[action.id] }
  }));
}
