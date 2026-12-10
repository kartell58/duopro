const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };

export function createLogger({ level = 'info', stream = process.stderr } = {}) {
  const threshold = LEVELS[level] ?? LEVELS.info;

  const emit = (name, fields) => {
    if (LEVELS[name] < threshold) return;
    const entry = { time: new Date().toISOString(), level: name, ...fields };
    stream.write(`${JSON.stringify(entry)}\n`);
  };

  return {
    debug: (fields) => emit('debug', fields),
    info: (fields) => emit('info', fields),
    warn: (fields) => emit('warn', fields),
    error: (fields) => emit('error', fields),
  };
}

export const silentLogger = createLogger({ level: 'silent' });
