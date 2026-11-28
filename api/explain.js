/** @import { ApiRequest } from '../lib/http.js' */
import { isValidAqi, MAX_AQI } from '../shared/aqi.js';
import { makePlan } from '../shared/actions.js';
import { validateProfile } from '../shared/profile.js';
import { readAiConfig } from '../lib/config.js';
import { HttpError } from '../lib/errors.js';
import { isJsonRequest, readJson } from '../lib/http.js';
import { createRoute } from '../lib/route.js';
import { rankActions } from '../lib/services/gemini.js';

/**
 * Browsers label cross-site requests; reject them so other sites cannot spend the AI quota.
 * @param {ApiRequest} req
 */
function assertSameSite(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') throw new HttpError(403, 'Cross-site requests are not allowed.');
}

/**
 * @param {unknown} input
 * @returns {{ profile: import('../shared/types.js').Profile, aqi: number }}
 */
function parsePlanInput(input) {
  const body = /** @type {{ profile?: unknown, aqi?: unknown } | null} */ (input);
  const profile = validateProfile(body?.profile);
  const aqi = body?.aqi;
  if (!profile || !isValidAqi(aqi) || aqi > MAX_AQI) throw new HttpError(400, 'Invalid plan inputs.');
  return { profile, aqi };
}

/**
 * POST /api/explain { profile, aqi } → { order: ActionId[] }
 * Opt-in: Gemini only reorders the IDs of the rule-based plan.
 */
export default createRoute({
  method: 'POST',
  name: 'explain',
  unavailableMessage: 'AI prioritization is unavailable. Your standard plan remains available.',
  async handle(req) {
    assertSameSite(req);
    const config = readAiConfig();
    if (!config.ready) throw new HttpError(config.status, config.reason);
    if (!isJsonRequest(req)) throw new HttpError(415, 'Content-Type must be application/json.');
    const { profile, aqi } = parsePlanInput(await readJson(req));
    const actions = makePlan(profile, { aqi });
    const order = await rankActions({ apiKey: config.apiKey, model: config.model, actions, context: { profile, aqi } });
    return { body: { order } };
  }
});
