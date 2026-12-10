import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createDuolingoClient } from './duolingo/client.js';
import { createGoalsClient } from './duolingo/goals.js';
import { createAchievementsClient } from './duolingo/achievements.js';
import { createLogger } from './logger.js';

const VERSION = '0.1.0';

export function start({ config = loadConfig(), logger = createLogger({ level: process.env.LOG_LEVEL }) } = {}) {
  const client = createDuolingoClient({ config });
  const goals = createGoalsClient({ config });
  const achievements = createAchievementsClient({ config });
  const app = createApp({ config, client, goals, achievements, version: VERSION, logger });
  const server = createServer(app);

  server.listen(config.port, config.host, () => {
    logger.info({ msg: 'duopro listening', host: config.host, port: config.port, version: VERSION });
  });

  const shutdown = () => {
    logger.info({ msg: 'duopro shutting down' });
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3_000).unref();
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  return { server, config };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  start();
}
