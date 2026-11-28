/** @import { Action, ActionId } from '../../shared/types.js' */
import { UPSTREAM_URLS } from '../config.js';
import { UpstreamError } from '../errors.js';
import { fetchJson } from '../http.js';

/**
 * @param {Action[]} actions
 * @param {unknown} context
 */
function buildPrompt(actions, context) {
  const summary = actions.map(({ id, category, title }) => ({ id, category, title }));
  return [
    'Rank all these action IDs by relevance for the household.',
    'Return only a JSON array containing each ID exactly once, no other text.',
    `Actions: ${JSON.stringify(summary)}.`,
    `Context: ${JSON.stringify(context)}`
  ].join(' ');
}

/**
 * True when `order` contains every trusted ID exactly once and nothing else.
 * @template {string} T
 * @param {unknown} order
 * @param {readonly T[]} ids
 * @returns {order is T[]}
 */
export function isPermutation(order, ids) {
  return (
    Array.isArray(order) &&
    order.length === ids.length &&
    new Set(order).size === ids.length &&
    order.every((id) => ids.includes(id))
  );
}

/** @param {any} data */
function parseModelOrder(data) {
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new UpstreamError('Model returned invalid JSON', { cause: error });
  }
}

/**
 * Asks Gemini to order trusted actions. The model can only reorder fixed IDs, so it cannot
 * add health claims; any other response is rejected.
 * @param {{ apiKey: string, model: string, actions: Action[], context: unknown }} request
 * @returns {Promise<ActionId[]>}
 */
export async function rankActions({ apiKey, model, actions, context }) {
  const data = await fetchJson(`${UPSTREAM_URLS.gemini}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: buildPrompt(actions, context) }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.2, maxOutputTokens: 200 }
    })
  });
  const order = parseModelOrder(data);
  if (!isPermutation(order, actions.map((action) => action.id))) throw new UpstreamError('Invalid model response');
  return order;
}
