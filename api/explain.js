import { isJsonRequest, method, readJson, send } from '../lib/http.js';
import { makePlan, validateProfile } from '../lib/planner.js';
import { DEFAULT_MODEL, isValidModelName, rankActions } from '../lib/services/gemini.js';
import { isValidAqi } from '../lib/validation.js';

const MAX_AQI = 1000;

function configurationError() {
  if (!process.env.GEMINI_API_KEY) return 'AI prioritization is not configured. Your standard plan remains available.';
  if (process.env.AI_RATE_LIMIT_CONFIRMED !== '1') return 'AI prioritization is disabled until deployment rate limiting is configured.';
  return null;
}

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  const unavailable = configurationError();
  if (unavailable) return send(res, 503, { error: unavailable });
  if (!isJsonRequest(req)) return send(res, 415, { error: 'Content-Type must be application/json.' });

  let input;
  try {
    input = await readJson(req);
  } catch {
    return send(res, 400, { error: 'Invalid request body.' });
  }
  const profile = validateProfile(input?.profile);
  const aqi = input?.aqi;
  if (!profile || !isValidAqi(aqi) || aqi > MAX_AQI) return send(res, 400, { error: 'Invalid plan inputs.' });

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  if (!isValidModelName(model)) return send(res, 503, { error: 'AI configuration is invalid.' });

  try {
    const actions = makePlan(profile, { aqi, hours: [] });
    const order = await rankActions({
      apiKey: process.env.GEMINI_API_KEY, model, actions, context: { profile, aqi }
    });
    return send(res, 200, { order });
  } catch (error) {
    console.error('AI prioritization failed:', error.message);
    return send(res, 502, { error: 'AI prioritization is unavailable. Your standard plan remains available.' });
  }
}
