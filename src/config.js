const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

const list = (value) =>
  String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

export const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36';

export function loadConfig(env = process.env) {
  return {
    host: env.HOST || '127.0.0.1',
    port: num(env.PORT, 8790),
    logLevel: env.LOG_LEVEL || 'info',

    requestTimeoutMs: num(env.REQUEST_TIMEOUT_MS, 25_000),
    maxBodyBytes: num(env.MAX_BODY_BYTES, 64 * 1024),

    rateLimit: {
      windowMs: num(env.RATE_LIMIT_WINDOW_MS, 60_000),
      max: num(env.RATE_LIMIT_PER_MIN, 60),
    },

    corsOrigins: list(env.CORS_ORIGINS),

    duolingo: {
      webBase: env.DUOLINGO_WEB_BASE || 'https://www.duolingo.com',
      storiesBase: env.DUOLINGO_STORIES_BASE || 'https://stories.duolingo.com',
      userAgent: env.USER_AGENT || DEFAULT_USER_AGENT,
      timeoutMs: num(env.DUOLINGO_TIMEOUT_MS, 20_000),
      defaultStorySlug: env.DUOLINGO_STORY_SLUG || 'fr-en-le-passeport',
      defaultFromLanguage: env.DUOLINGO_FROM_LANGUAGE || 'fr',
      defaultLearningLanguage: env.DUOLINGO_LEARNING_LANGUAGE || 'en',
    },

    userscriptFile: env.USERSCRIPT_FILE || 'userscript/duopro.user.js',
  };
}
