import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const html = readFileSync(join(root, 'public/index.html'), 'utf8');

/** Maps a browser URL path to its source file (the server mounts `shared/` at `/shared/`). @param {string} url */
const sourceFor = (url) => join(root, url.startsWith('/shared/') ? url.slice(1) : `public${url}`);

/** Runtime (non-type) imports of a browser module, as absolute URL paths. @param {string} url */
function importsOf(url) {
  const code = readFileSync(sourceFor(url), 'utf8');
  return [...code.matchAll(/^import [^;]*? from '([^']+)';$/gm)].map((match) => posix.join(posix.dirname(url), match[1]));
}

test('every module the client loads is preloaded, and every preload is used', () => {
  const graph = new Set();
  const queue = ['/client.js'];
  while (queue.length) {
    const url = /** @type {string} */ (queue.pop());
    for (const dep of importsOf(url)) if (!graph.has(dep)) { graph.add(dep); queue.push(dep); }
  }
  const preloaded = new Set([...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((match) => match[1]));
  assert.deepEqual([...preloaded].sort(), [...graph].sort());
});

test('every element id the script expects exists in the markup exactly once', () => {
  const elements = readFileSync(join(root, 'public/js/elements.js'), 'utf8');
  const ids = [...elements.matchAll(/byId\('([^']+)'/g)].map((match) => match[1]);
  assert.ok(ids.length > 20);
  for (const id of ids) {
    assert.equal(html.split(`id="${id}"`).length - 1, 1, `#${id}`);
  }
});

test('markup follows accessibility conventions the UI relies on', () => {
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<a class="skip" href="#main">/);
  for (const [, attrs] of html.matchAll(/<a ([^>]*target="_blank"[^>]*)>/g)) {
    assert.match(attrs, /rel="noopener noreferrer"/);
  }
  assert.equal(html.match(/target="_blank"/g)?.length, html.match(/\(opens in a new tab\)/g)?.length);
  for (const [, id] of html.matchAll(/<(?:input|select) id="([^"]+)"/g)) {
    assert.match(html, new RegExp(`<label for="${id}"|<label><input type="checkbox" id="${id}"`), `label for #${id}`);
  }
  assert.doesNotMatch(html, /\sstyle="/, 'no inline styles (CSP style-src self)');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/, 'no inline scripts (CSP script-src self)');
});

test('browser code never writes HTML strings', () => {
  const dir = join(root, 'public/js');
  for (const file of [...readdirSync(dir).map((name) => join(dir, name)), join(root, 'public/client.js')]) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
  }
  assert.ok(dirname(dir));
});
