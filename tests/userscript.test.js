import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
const userscript = readFileSync(new URL('userscript/duopro.user.js', root), 'utf8');

test('the built userscript is versioned like the package', () => {
  const escaped = pkg.version.replaceAll('.', '\\.');
  assert.match(userscript, new RegExp(`@version\\s+${escaped}`));
  assert.doesNotMatch(userscript, /__DUOPRO_VERSION__|\{\{VERSION\}\}/);
});

test('the bundle contains the hooks, planner, solver and ui', () => {
  for (const needle of [
    'function installHooks',
    'function planChallenge',
    'function solveCurrent',
    'function mountUi',
    'function patchUserPayload',
    'function buildSessionCompletion',
  ]) {
    assert.ok(userscript.includes(needle), `bundle is missing ${needle}`);
  }
});

test('the bundle is one strict IIFE after the metadata block', () => {
  const body = userscript.slice(userscript.indexOf('// ==/UserScript=='));
  assert.match(body, /\(function \(\) \{/);
  assert.match(body, /'use strict';/);
  assert.doesNotMatch(body, /^\s*(import|export)\s/m);
});
