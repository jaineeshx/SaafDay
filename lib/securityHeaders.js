import { readFileSync } from 'node:fs';

/**
 * Security headers are defined once in vercel.json (applied by Vercel in production) and
 * reused here so the local server sends exactly the same set.
 * @type {Readonly<Record<string, string>>}
 */
export const securityHeaders = Object.freeze(
  Object.fromEntries(
    JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
      .headers.find((/** @type {{ source: string }} */ rule) => rule.source === '/(.*)')
      .headers.map((/** @type {{ key: string, value: string }} */ header) => [header.key, header.value])
  )
);
