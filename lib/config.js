/** Server-side constants and environment access. Nothing here is sent to the browser. */

export const UPSTREAM_TIMEOUT_MS = 8_000;
export const MAX_BODY_BYTES = 8_192;
/** Browser/CDN cache lifetime for public upstream data. */
export const PUBLIC_CACHE_SECONDS = 300;
/** Server-side upstream cache: identical lookups within this window reuse one response. */
export const UPSTREAM_CACHE = Object.freeze({ ttlMs: 5 * 60_000, maxEntries: 500 });

export const RATE_LIMITS = Object.freeze({
  data: Object.freeze({ windowMs: 60_000, max: 60 }),
  ai: Object.freeze({ windowMs: 60_000, max: 15 })
});

export const UPSTREAM_URLS = Object.freeze({
  geocoding: 'https://geocoding-api.open-meteo.com/v1/search',
  airQuality: 'https://air-quality-api.open-meteo.com/v1/air-quality',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/models'
});

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const MODEL_PATTERN = /^[a-zA-Z0-9._-]{1,80}$/;

/**
 * @typedef {{ ready: true, apiKey: string, model: string } | { ready: false, status: 503, reason: string }} AiConfig
 */

/**
 * Reads Gemini settings at request time so deployments can toggle them without a rebuild.
 * The AI route stays off until a distributed rate limit is explicitly confirmed.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {AiConfig}
 */
export function readAiConfig(env = process.env) {
  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) {
    return { ready: false, status: 503, reason: 'AI prioritization is not configured. Your standard plan remains available.' };
  }
  if (env.AI_RATE_LIMIT_CONFIRMED !== '1') {
    return { ready: false, status: 503, reason: 'AI prioritization is disabled until deployment rate limiting is configured.' };
  }
  const model = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  if (!MODEL_PATTERN.test(model)) return { ready: false, status: 503, reason: 'AI configuration is invalid.' };
  return { ready: true, apiKey, model };
}
