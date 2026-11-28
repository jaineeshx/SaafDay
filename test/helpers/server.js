import { createApp } from '../../lib/server.js';

/**
 * Starts the app on an ephemeral port.
 * @param {Parameters<typeof createApp>[0]} [options]
 */
export async function startServer(options) {
  const server = createApp(options);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return {
    base: `http://127.0.0.1:${port}`,
    port,
    /** @returns {Promise<void>} */
    close: () => new Promise((resolve) => server.close(() => resolve()))
  };
}
