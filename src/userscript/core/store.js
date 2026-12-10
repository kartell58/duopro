export const DEFAULT_SETTINGS = Object.freeze({
  autoPlay: false,
  superUnlock: false,
  lessonShortener: false,
  storyShortener: false,
  safeMode: true,
  solveDelayMs: 500,
  showPanel: true,
  serverUrl: 'http://127.0.0.1:8790',
});

/**
 * Keeps only known keys whose stored type matches the default, so a stale or
 * corrupted localStorage entry can never flip a boolean into a string.
 */
export function mergeSettings(base = DEFAULT_SETTINGS, stored = {}) {
  const merged = { ...base };
  if (!stored || typeof stored !== 'object') return merged;

  for (const key of Object.keys(base)) {
    if (stored[key] === undefined) continue;
    if (typeof stored[key] !== typeof base[key]) continue;
    merged[key] = stored[key];
  }

  if (merged.solveDelayMs < 50) merged.solveDelayMs = 50;
  if (merged.solveDelayMs > 10_000) merged.solveDelayMs = 10_000;

  return merged;
}
