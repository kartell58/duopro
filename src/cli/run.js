#!/usr/bin/env node
import { main } from './index.js';

main().catch((err) => {
  console.error(err?.stack || err?.message || String(err));
  process.exitCode = 1;
});
