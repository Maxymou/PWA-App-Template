import { createContext } from './app.ts';
import { type Config, requireInitialAdmin } from './config/env.ts';
import type { AppContext } from './context.ts';
import { openDatabase } from './db/database.ts';
import { migrate } from './db/migrations.ts';
import { importLegacyData } from './legacy-import.ts';
import type { Logger } from './lib/logger.ts';

/** Prépare les données : schéma, reprise de la V1, premier administrateur. */
export async function bootstrap(config: Config, logger: Logger, now: () => number = Date.now): Promise<AppContext> {
  const db = openDatabase(config.paths.database);
  try {
    migrate(db, logger);
    const context = createContext({ config, db, logger, now });
    await importLegacyData(context);
    if (context.users.count() === 0) {
      const { username, password, displayName } = requireInitialAdmin(config);
      await context.users.create(
        { username, password, displayName, role: 'admin' },
        { mustChangePassword: config.isProduction },
      );
      logger.info('Premier administrateur créé', { username });
    }
    return context;
  } catch (error) {
    db.close();
    throw error;
  }
}
