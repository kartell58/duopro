import { DEFAULT_SETTINGS, mergeSettings } from '../core/store.js';

export const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;

const SETTINGS_KEY = 'duopro.settings.v1';
const STATS_KEY = 'duopro.stats.v1';

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be unavailable in private windows */
  }
}

export const state = {
  version: '__DUOPRO_VERSION__',
  settings: mergeSettings(DEFAULT_SETTINGS, readJson(SETTINGS_KEY, {})),
  stats: { solved: 0, xp: 0, ...readJson(STATS_KEY, {}) },
  status: 'aguardando desafio…',
  logs: [],
};

const listeners = new Set();

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* a broken listener must not stop the others */
    }
  }
}

export function setSetting(key, value) {
  if (!(key in state.settings)) return;
  state.settings[key] = value;
  writeJson(SETTINGS_KEY, state.settings);
  emit();
}

export function bumpStats(delta) {
  for (const [key, value] of Object.entries(delta)) {
    state.stats[key] = (Number(state.stats[key]) || 0) + value;
  }
  writeJson(STATS_KEY, state.stats);
  emit();
}

export function resetStats() {
  state.stats = { solved: 0, xp: 0 };
  writeJson(STATS_KEY, state.stats);
  emit();
}

export function setStatus(status) {
  state.status = status;
  emit();
}

export function log(message, level = 'info') {
  state.logs.push({ time: Date.now(), message: String(message), level });
  if (state.logs.length > 60) state.logs.shift();
  const method = level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log';
  try {
    console[method]('[DuoPRO]', message);
  } catch {
    /* ignore */
  }
  emit();
}
