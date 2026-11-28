/**
 * Replaces global fetch for the duration of a test and records calls.
 * @param {import('node:test').TestContext} t
 * @param {(url: string, init?: RequestInit) => Response | Promise<Response>} respond
 */
export function mockFetch(t, respond) {
  /** @type {{ url: string, init?: RequestInit }[]} */
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (/** @type {string | URL} */ url, /** @type {RequestInit} */ init) => {
    calls.push({ url: String(url), init });
    return respond(String(url), init);
  });
  return calls;
}

/** @param {unknown} body @param {number} [status] */
export const json = (body, status = 200) => Response.json(body, { status });
