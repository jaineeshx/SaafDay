import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_GEMINI_MODEL, readAiConfig } from '../../lib/config.js';

test('AI stays disabled until a key and the rate-limit confirmation are both set', () => {
  assert.deepEqual(readAiConfig({}), {
    ready: false, status: 503, reason: 'AI prioritization is not configured. Your standard plan remains available.'
  });
  const unconfirmed = readAiConfig({ GEMINI_API_KEY: 'k', AI_RATE_LIMIT_CONFIRMED: 'true' });
  assert.equal(unconfirmed.ready, false);
  assert.match(!unconfirmed.ready ? unconfirmed.reason : '', /rate limiting/);
});

test('uses the default model and rejects model names that could alter the request path', () => {
  const env = { GEMINI_API_KEY: 'k', AI_RATE_LIMIT_CONFIRMED: '1' };
  assert.deepEqual(readAiConfig(env), { ready: true, apiKey: 'k', model: DEFAULT_GEMINI_MODEL });
  assert.equal(readAiConfig({ ...env, GEMINI_MODEL: 'gemini-2.0-pro' }).ready, true);
  for (const model of ['a/b', '../x', 'm?key=1', 'bad model', 'x'.repeat(81)]) {
    assert.equal(readAiConfig({ ...env, GEMINI_MODEL: model }).ready, false, model);
  }
});
