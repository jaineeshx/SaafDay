/** @import { IncomingMessage, ServerResponse } from 'node:http' */
import { MAX_BODY_BYTES, UPSTREAM_TIMEOUT_MS } from './config.js';
import { HttpError, UpstreamError } from './errors.js';

/**
 * Request as seen by both the local server and Vercel (which may pre-parse `body`).
 * @typedef {IncomingMessage & { body?: unknown }} ApiRequest
 */

/**
 * Sends a JSON response. Responses are `no-store` unless `headers` overrides it.
 * @param {ServerResponse} res
 * @param {number} status
 * @param {unknown} data
 * @param {Record<string, string>} [headers]
 */
export function sendJson(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value);
  res.end(JSON.stringify(data));
}

/** @param {Pick<IncomingMessage, 'url'>} req */
export function queryParams(req) {
  return new URL(req.url ?? '/', 'http://localhost').searchParams;
}

/** @param {Pick<IncomingMessage, 'headers'>} req */
export function isJsonRequest(req) {
  return /^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '');
}

/**
 * Fetches JSON with a timeout. Network failures, timeouts, non-2xx statuses and invalid
 * JSON all become an {@link UpstreamError}.
 * @param {string | URL} url
 * @param {RequestInit} [options]
 * @returns {Promise<any>}
 */
export async function fetchJson(url, options = {}) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
  } catch (error) {
    throw new UpstreamError('Upstream request failed', { cause: error });
  }
  if (!response.ok) throw new UpstreamError(`Upstream service returned ${response.status}`);
  try {
    return await response.json();
  } catch (error) {
    throw new UpstreamError('Upstream returned invalid JSON', { cause: error });
  }
}

const tooLarge = () => new HttpError(413, 'Request body is too large.');
const invalidBody = () => new HttpError(400, 'Invalid request body.');

/**
 * Returns the raw body text. Vercel exposes a pre-parsed `req.body` (whose getter throws
 * on malformed JSON); the local server streams it.
 * @param {ApiRequest} req
 * @param {number} limit
 * @returns {Promise<string>}
 */
async function readRawBody(req, limit) {
  let parsed;
  try {
    parsed = req.body;
  } catch {
    throw invalidBody();
  }
  if (parsed !== undefined) {
    const raw = typeof parsed === 'string' ? parsed : JSON.stringify(parsed);
    if (Buffer.byteLength(raw) > limit) throw tooLarge();
    return raw;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.from(chunk);
    size += buffer.length;
    if (size > limit) throw tooLarge();
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Reads and parses a JSON request body: 413 when larger than `limit` bytes, 400 when malformed.
 * @param {ApiRequest} req
 * @param {number} [limit]
 * @returns {Promise<unknown>}
 */
export async function readJson(req, limit = MAX_BODY_BYTES) {
  const raw = await readRawBody(req, limit);
  try {
    return JSON.parse(raw);
  } catch {
    throw invalidBody();
  }
}
