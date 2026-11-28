import { fetchJson, method, readJson, send } from '../lib/http.js';
import { makePlan, validateProfile } from '../public/lib/planner.js';

export default async function handler(req, res) {
  if (!method(req, res, 'POST')) return;
  if (!process.env.GEMINI_API_KEY) return send(res, 503, { error: 'AI prioritization is not configured. Your standard plan remains available.' });
  if (process.env.AI_RATE_LIMIT_CONFIRMED !== '1') return send(res, 503, { error: 'AI prioritization is disabled until deployment rate limiting is configured.' });
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    return send(res, 415, { error: 'Content-Type must be application/json.' });
  }
  let input;
  try {
    input = await readJson(req);
  } catch {
    return send(res, 400, { error: 'Invalid request body.' });
  }
  const profile = validateProfile(input?.profile);
  const aqi = input?.aqi;
  if (!profile || !Number.isFinite(aqi) || aqi < 0 || aqi > 1000) {
    return send(res, 400, { error: 'Invalid plan inputs.' });
  }
  // Only fixed action identifiers are returned to the browser; the model cannot add health claims.
  const actions = makePlan(profile, { aqi, hours: [] });
  const ids = actions.map((action) => action.id);
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  if (!/^[a-zA-Z0-9._-]{1,80}$/.test(model)) return send(res, 503, { error: 'AI configuration is invalid.' });
  try {
    const data = await fetchJson(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `Rank all these action IDs by relevance for the household. Return only a JSON array containing each ID exactly once, no other text. Actions: ${JSON.stringify(actions.map(({ id, category, title }) => ({ id, category, title })))}. Context: ${JSON.stringify({ profile, aqi })}` }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 200 }
      })
    });
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const order = JSON.parse(text);
    if (!Array.isArray(order) || order.length !== ids.length || new Set(order).size !== ids.length ||
        !order.every((id) => typeof id === 'string' && ids.includes(id))) throw new Error('Invalid model response');
    return send(res, 200, { order });
  } catch (error) {
    console.error('AI prioritization failed:', error.message);
    return send(res, 502, { error: 'AI prioritization is unavailable. Your standard plan remains available.' });
  }
}
