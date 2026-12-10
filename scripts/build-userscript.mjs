#!/usr/bin/env node
/**
 * Zero-dependency bundler for the userscript.
 *
 * The source lives in small ESM modules so the pure parts can be unit-tested by
 * `node --test`. This script walks the imports, drops the import/export syntax
 * and wraps everything in one IIFE next to the Tampermonkey header.
 *
 *   node scripts/build-userscript.mjs          # write userscript/duopro.user.js
 *   node scripts/build-userscript.mjs --check  # fail when the committed file is stale
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ENTRY = resolve(ROOT, 'src/userscript/runtime/main.js');
const HEADER = resolve(ROOT, 'src/userscript/header.txt');
const OUTPUT = resolve(ROOT, 'userscript/duopro.user.js');

const IMPORT_RE = /^import\s+(?:\{([^}]+)\}|([\w$]+))\s+from\s+['"]([^'"]+)['"];?\s*$/gm;

function transform(source) {
  return source
    .replace(IMPORT_RE, '')
    .replace(/^export\s+(async\s+)?function\s/gm, (_, asyncPrefix) => `${asyncPrefix || ''}function `)
    .replace(/^export\s+const\s/gm, 'const ')
    .replace(/^export\s+let\s/gm, 'let ')
    .replace(/^export\s+\{[^}]*\};?\s*$/gm, '')
    .trim();
}

function bundle(entryFile) {
  const seen = new Set();
  const modules = [];

  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);

    const source = readFileSync(file, 'utf8');
    const dependencies = [];
    for (const match of source.matchAll(IMPORT_RE)) {
      dependencies.push(resolve(dirname(file), match[3]));
    }
    for (const dependency of dependencies) visit(dependency);
    modules.push(transform(source));
  }

  visit(entryFile);
  return modules.join('\n\n');
}

export function build() {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
  const header = readFileSync(HEADER, 'utf8').replaceAll('{{VERSION}}', pkg.version);
  const body = bundle(ENTRY).replaceAll('__DUOPRO_VERSION__', pkg.version);

  return `${header}\n(function () {\n  'use strict';\n\n${body}\n})();\n`;
}

const content = build();

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(OUTPUT, 'utf8');
  } catch {
    current = '';
  }
  if (current !== content) {
    console.error('userscript/duopro.user.js is stale — run `npm run build`');
    process.exit(1);
  }
  console.log('userscript/duopro.user.js is up to date');
} else {
  writeFileSync(OUTPUT, content);
  console.log(`wrote userscript/duopro.user.js (${content.length} bytes)`);
}
