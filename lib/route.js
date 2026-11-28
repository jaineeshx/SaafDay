/** @import { ServerResponse } from 'node:http' */
/** @import { ApiRequest } from './http.js' */
import { HttpError, UpstreamError } from './errors.js';
import { sendJson } from './http.js';

/**
 * @typedef {object} RouteResult
 * @property {unknown} body JSON response body.
 * @property {number} [cacheSeconds] When set, the response is publicly cacheable.
 */

/**
 * @typedef {object} RouteOptions
 * @property {'GET' | 'POST'} method
 * @property {string} name Used in logs.
 * @property {string} unavailableMessage Returned with 502 when an upstream service fails.
 * @property {(req: ApiRequest) => Promise<RouteResult>} handle
 */

/**
 * Wraps a handler with method enforcement and a single error boundary:
 * {@link HttpError} → its status and message, {@link UpstreamError} → 502, anything else → 500.
 * Internal error details are logged but never returned.
 * @param {RouteOptions} options
 * @returns {(req: ApiRequest, res: ServerResponse) => Promise<void>}
 */
export function createRoute({ method, name, unavailableMessage, handle }) {
  return async function route(req, res) {
    if (req.method !== method) {
      sendJson(res, 405, { error: 'Method not allowed.' }, { Allow: method });
      return;
    }
    try {
      const { body, cacheSeconds } = await handle(req);
      sendJson(res, 200, body, cacheSeconds ? { 'Cache-Control': `public, max-age=${cacheSeconds}` } : {});
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message }, error.headers);
      } else if (error instanceof UpstreamError) {
        console.error(`[${name}] upstream failure:`, error.message);
        sendJson(res, 502, { error: unavailableMessage });
      } else {
        console.error(`[${name}] unexpected error:`, error);
        sendJson(res, 500, { error: 'Something went wrong. Please try again.' });
      }
    }
  };
}
