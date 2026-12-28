import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createContext } from './app.ts';
import { loadConfig } from './config/env.ts';
import { openDatabase } from './db/database.ts';
import { appliedMigrations } from './db/migrations.ts';
import { createLogger } from './lib/logger.ts';

/** Outils d'exploitation, lancés avec « docker compose exec backend node src/cli.ts … ». */
const [command, argument] = process.argv.slice(2);
const config = loadConfig(process.env);
const db = openDatabase(config.paths.database);

try {
  switch (command) {
    case 'snapshot': {
      if (!argument) throw new Error('Usage : cli.ts snapshot <fichier>');
      fs.mkdirSync(path.dirname(argument), { recursive: true, mode: 0o700 });
      fs.rmSync(argument, { force: true });
      db.snapshot(argument);
      break;
    }
    case 'schema':
      console.log(appliedMigrations(db).join('\n'));
      break;
    case 'reset-password': {
      const { users } = createContext({ config, db, logger: createLogger('silent'), now: Date.now });
      const user = users.findByUsername((argument ?? '').trim().toLowerCase());
      if (!user) throw new Error('Usage : cli.ts reset-password <identifiant existant>');
      const password = crypto.randomBytes(15).toString('base64url');
      await users.setPassword(user.id, password, { mustChange: true });
      console.log(`Mot de passe temporaire de ${user.username} : ${password}`);
      break;
    }
    default:
      throw new Error('Commandes : snapshot <fichier> | schema | reset-password <identifiant>');
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  db.close();
}
