import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FORBIDDEN, findMatches, textFiles } from '../scripts/public-hygiene.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

// Written in pieces so that this file passes its own check.
const required: Array<[string, RegExp]> = [
  ['tesa' + 'biz', new RegExp('tesa' + 'biz', 'i')],
  ['pay' + '-bo', new RegExp('pay' + '-bo', 'i')],
  ['be' + 'ta', new RegExp('\\bbe' + 'ta\\b', 'i')],
  ['KAIA' + '-Bolivia', new RegExp('KAIA' + '-Bolivia', 'i')],
  ['encript' + '64', new RegExp('encript' + '64', 'i')],
];

for (const [name, pattern] of required) {
  test(`the repository has no "${name}"`, () => {
    assert.deepEqual(findMatches(root, pattern), []);
  });
}

for (const { name, pattern } of FORBIDDEN) {
  test(`check-scaffold rule: ${name}`, () => {
    assert.deepEqual(findMatches(root, pattern), []);
  });
}

test('the scan covers the public files', () => {
  const paths = new Set([...textFiles(root)].map((f) => f.path));
  for (const path of [
    '.claude-plugin/plugin.json',
    '.mcp.json',
    'README.md',
    'TERMS.md',
    'PRIVACY.md',
    'openapi/openapi-v1.yaml',
    'sdk/src/client.ts',
    'scripts/public-hygiene.mjs',
    'tests/public-hygiene.test.ts',
    'ui/qr-charge.html',
  ]) {
    assert.ok(paths.has(path), path);
  }
});

test('the scan detects each forbidden text, in content and in file names', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hygiene-'));
  t.after(() => rmSync(dir, { recursive: true }));
  mkdirSync(join(dir, 'docs'));
  for (const [i, [text]] of required.entries()) {
    writeFileSync(join(dir, 'docs', `${i}.md`), `ok\nuses ${text.toUpperCase()} here\n`);
  }
  writeFileSync(join(dir, `${required[0]![0]}.txt`), 'ok');
  for (const [i, [, pattern]] of required.entries()) {
    const found = findMatches(dir, pattern);
    assert.ok(found.includes(`docs/${i}.md:2`), String(pattern));
    assert.ok(FORBIDDEN.some((rule) => rule.pattern.source === pattern.source));
  }
  assert.ok(findMatches(dir, required[0]![1]).includes(`${required[0]![0]}.txt:0`));
});
