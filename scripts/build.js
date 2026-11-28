/**
 * Vercel serves only `public/`, so copy the isomorphic `shared/` modules next to the
 * browser code. Locally, lib/static.js serves `shared/` directly and no build is needed.
 */
import { cp, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../shared', import.meta.url));
const target = fileURLToPath(new URL('../public/shared', import.meta.url));

await rm(target, { recursive: true, force: true });
await cp(source, target, { recursive: true });
console.log('Copied shared/ to public/shared/');
