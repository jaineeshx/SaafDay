/**
 * @typedef {object} RequestTicket
 * @property {AbortSignal} signal Aborted when a newer request starts or the slot is cancelled.
 * @property {() => boolean} isCurrent False once superseded, so stale responses are ignored.
 */

/**
 * "Latest request wins": starting a request aborts the previous one, so slow responses
 * can never overwrite newer state and superseded network calls are cancelled.
 */
export function createLatestRequest() {
  /** @type {AbortController | null} */
  let controller = null;
  let generation = 0;

  return {
    /** @returns {RequestTicket} */
    start() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      const id = ++generation;
      return { signal: current.signal, isCurrent: () => id === generation };
    },
    cancel() {
      controller?.abort();
      controller = null;
      generation++;
    }
  };
}

/** @param {unknown} error */
export function isAbortError(error) {
  return error instanceof Error && error.name === 'AbortError';
}
