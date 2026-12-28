import { createApp } from './app.ts';
import { bootstrap } from './bootstrap.ts';
import { appVersion } from './config/app-identity.ts';
import { ConfigError, loadConfig } from './config/env.ts';
import { createLogger } from './lib/logger.ts';

const fallbackLogger = createLogger('info');

try {
  const config = loadConfig(process.env);
  const logger = createLogger(config.logLevel);
  const context = await bootstrap(config, logger);
  const server = createApp(context).listen(config.port, (error?: Error) => {
    if (error) throw error;
    logger.info('Backend démarré', { port: config.port, version: appVersion, revision: config.revision });
  });
  // Un client lent ne doit pas immobiliser de connexion.
  server.requestTimeout = 30_000;
  server.headersTimeout = 15_000;

  const stop = (signal: string) => {
    logger.info('Arrêt demandé', { signal });
    server.close(() => {
      context.db.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
} catch (error) {
  if (error instanceof ConfigError) fallbackLogger.error(error.message);
  else fallbackLogger.error('Démarrage impossible', { error });
  process.exit(1);
}
