import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));

test('build copies shared/ verbatim into public/shared/ for static hosting', () => {
  execFileSync(process.execPath, ['scripts/build.js'], { cwd: root, stdio: 'pipe' });
  const files = readdirSync(`${root}shared`).sort();
  assert.deepEqual(readdirSync(`${root}public/shared`).sort(), files);
  for (const file of files) {
    assert.equal(readFileSync(`${root}public/shared/${file}`, 'utf8'), readFileSync(`${root}shared/${file}`, 'utf8'), file);
  }
});
