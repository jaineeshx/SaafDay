export const MODES = ['car', 'motorcycle', 'transit', 'walk'];
export const TIMES = ['morning', 'afternoon', 'evening'];

export function validateProfile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const { mode, distance, time, children, purifier, flexible } = value;
  if (!MODES.includes(mode) || !TIMES.includes(time) ||
      typeof distance !== 'number' || !Number.isFinite(distance) || distance < 0 || distance > 200 ||
      typeof children !== 'boolean' || typeof purifier !== 'boolean' || typeof flexible !== 'boolean') return null;
  return { mode, distance, time, children, purifier, flexible };
}

export function category(aqi) {
  if (!Number.isFinite(aqi) || aqi < 0) return null;
  if (aqi <= 50) return { label: 'Good', tone: 'good', advice: 'A better day for outdoor time.' };
  if (aqi <= 100) return { label: 'Moderate', tone: 'moderate', advice: 'Unusually sensitive people may need to take care.' };
  if (aqi <= 150) return { label: 'Unhealthy for sensitive groups', tone: 'sensitive', advice: 'Sensitive groups should consider reducing prolonged outdoor exertion.' };
  if (aqi <= 200) return { label: 'Unhealthy', tone: 'unhealthy', advice: 'Consider reducing prolonged outdoor exertion.' };
  if (aqi <= 300) return { label: 'Very unhealthy', tone: 'very-unhealthy', advice: 'Avoid prolonged outdoor exertion and follow local health guidance.' };
  return { label: 'Hazardous', tone: 'hazardous', advice: 'Follow local emergency and health guidance.' };
}

const FORECAST_WINDOW_MS = 12 * 60 * 60 * 1000;
const SEVERE_AQI = 200;
const HIGH_AQI = 100;
const MASK_ADVICE = 'If an essential trip is unavoidable, consider a well-fitting particulate mask (such as N95/FFP2).';

/** Valid forecast hours from `now` up to 12 hours ahead. */
export function upcomingHours(hours, now = Date.now()) {
  return hours.filter((hour) =>
    Number.isFinite(hour.time) && hour.time * 1000 >= now &&
    hour.time * 1000 <= now + FORECAST_WINDOW_MS &&
    Number.isFinite(hour.aqi) && hour.aqi >= 0);
}

export function bestForecast(hours, now = Date.now()) {
  return upcomingHours(hours, now).reduce((best, hour) => !best || hour.aqi < best.aqi ? hour : best, null);
}

function outdoorAction(profile, aqi) {
  const base = { id: 'outside', category: 'OUTDOOR TIME' };
  if (aqi > SEVERE_AQI) {
    return {
      ...base, title: 'Move routines indoors',
      description: profile.children
        ? `Severe pollution: keep children's ${profile.time} play indoors and avoid strenuous outdoor activity. ${MASK_ADVICE}`
        : `Severe pollution: move ${profile.time} exercise and non-essential errands indoors. ${MASK_ADVICE}`,
      why: 'During severe smog, reducing time and exertion outdoors lowers exposure; follow local emergency guidance.',
      tag: 'Severe smog'
    };
  }
  if (aqi > HIGH_AQI) {
    return {
      ...base, title: 'Make outdoor time gentler',
      description: profile.children
        ? `Consider shorter outdoor play and lower-intensity activities during your usual ${profile.time} outings when pollution is high.`
        : `Consider shortening strenuous outdoor activities during your usual ${profile.time} outings when pollution is high.`,
      why: 'Less time breathing hard outdoors can reduce exposure; the effect cannot be quantified from AQI alone.',
      tag: 'Exposure awareness'
    };
  }
  return {
    ...base, title: 'Check before heading out',
    description: 'Conditions can change. Check the latest local guidance before a long outdoor activity.',
    why: 'A regional forecast is useful for planning but may miss pollution on your street.',
    tag: 'Exposure awareness'
  };
}

function homeAction(profile, aqi) {
  const severeTips = aqi > SEVERE_AQI
    ? ' Seal noticeable window or door drafts, damp-mop instead of dry-sweeping so dust stays settled, and keep one closed room as your cleanest indoor space.'
    : '';
  const advice = profile.purifier
    ? 'Run your purifier in the room you use most, with doors and windows closed when outdoor pollution is high. Follow the filter instructions.'
    : 'Avoid incense and indoor smoking. Use kitchen exhaust while cooking, and avoid opening windows during the worst outdoor pollution.';
  return {
    id: 'home', category: 'INDOOR AIR',
    title: profile.purifier ? 'Make your purifier count' : 'Keep indoor sources low',
    description: advice + severeTips,
    why: 'Indoor sources add particles; ventilation still matters, especially when cooking. Never block combustion-appliance ventilation.',
    tag: 'At home'
  };
}

function travelAction(profile) {
  const base = { id: 'travel', category: 'GETTING AROUND', tag: 'Lower emissions' };
  if (profile.mode === 'car' || profile.mode === 'motorcycle') {
    return {
      ...base, title: 'Rethink one trip',
      description: 'If feasible, combine errands or try public transport for a trip. Check local air conditions before choosing to walk or cycle.',
      why: 'Fewer vehicle trips can reduce tailpipe emissions. Exposure depends on the route and conditions.'
    };
  }
  return {
    ...base, title: 'Keep your route flexible',
    description: 'Your routine already avoids a private motor vehicle. Consider quieter routes and check air conditions before walking or cycling.',
    why: 'Traffic and proximity to pollution sources can affect exposure; individual exposure is not measured here.'
  };
}

const ALTERNATES = {
  outside: {
    title: 'Plan an indoor alternative',
    description: 'If outdoor conditions or your local guidance make an outing unsuitable, consider an indoor activity and check conditions again later.',
    why: 'Choosing whether to go outside depends on local conditions and individual needs, not the forecast alone.'
  },
  home: {
    title: 'Reduce indoor smoke',
    description: 'Avoid indoor smoking, incense and candles. Use kitchen exhaust while cooking, and follow any local guidance on ventilation.',
    why: 'Indoor activities can add particles even when windows are closed. Never block combustion-appliance ventilation.'
  },
  travel: {
    title: 'Combine your errands',
    description: 'Consider combining necessary trips, if practical, while checking local air conditions before choosing your route or mode.',
    why: 'Combining motor-vehicle trips can reduce distance travelled; exposure depends on your route and conditions.'
  }
};

/** Builds the three rule-based actions (outside, home, travel), each with a swap-in alternate. */
export function makePlan(profile, air, now = Date.now()) {
  if (!validateProfile(profile) || !category(air?.aqi)) throw new Error('Invalid plan inputs');
  const outdoor = outdoorAction(profile, air.aqi);
  const best = bestForecast(air.hours || [], now);
  if (profile.flexible && best && best.aqi < air.aqi - 10) {
    outdoor.description += ` The lowest forecast in the next 12 hours is around ${formatHour(best.time, air.timezone)} (US AQI ${Math.round(best.aqi)}); consider shifting errands if practical.`;
    outdoor.why += ' A lower forecast does not guarantee safe air.';
  }
  return [outdoor, homeAction(profile, air.aqi), travelAction(profile)]
    .map((action) => ({ ...action, alternate: { ...ALTERNATES[action.id] } }));
}

export function formatHour(timestamp, timezone) {
  try {
    return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', timeZone: timezone }).format(timestamp * 1000);
  } catch {
    return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC', timeZoneName: 'short' }).format(timestamp * 1000);
  }
}

// UK 2024 direct vehicle-km factors (single occupant) and local bus passenger-km.
export const FACTORS = { car: 0.16691, motorcycle: 0.11367, transit: 0.12999, walk: 0 };
export function tripImpact(distance, baseline, alternative) {
  if (!Number.isFinite(distance) || distance < 0 || distance > 200 ||
      !MODES.includes(baseline) || !MODES.includes(alternative)) return null;
  const before = distance * FACTORS[baseline];
  const after = distance * FACTORS[alternative];
  return { before, after, difference: before - after };
}
