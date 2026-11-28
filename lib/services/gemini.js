import { fetchJson } from '../http.js';

const MODEL_PATTERN = /^[a-zA-Z0-9._-]{1,80}$/;
export const DEFAULT_MODEL = 'gemini-2.5-flash';

export function isValidModelName(model) {
  return MODEL_PATTERN.test(model);
}

function buildPrompt(actions, context) {
  const summary = actions.map(({ id, category, title }) => ({ id, category, title }));
  return `Rank all these action IDs by relevance for the household. Return only a JSON array containing each ID exactly once, no other text. Actions: ${JSON.stringify(summary)}. Context: ${JSON.stringify(context)}`;
}

/** True when `order` contains every trusted ID exactly once and nothing else. */
export function isPermutation(order, ids) {
  return Array.isArray(order) && order.length === ids.length && new Set(order).size === ids.length &&
    order.every((id) => typeof id === 'string' && ids.includes(id));
}

/**
 * Asks Gemini to order trusted actions. The model only reorders fixed IDs, so it
 * cannot add health claims; any other response is rejected.
 */
export async function rankActions({ apiKey, model, actions, context }) {
  const data = await fetchJson(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: buildPrompt(actions, context) }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 200 }
    })
  });
  const order = JSON.parse(data.candidates?.[0]?.content?.parts?.[0]?.text);
  if (!isPermutation(order, actions.map((action) => action.id))) throw new Error('Invalid model response');
  return order;
}
