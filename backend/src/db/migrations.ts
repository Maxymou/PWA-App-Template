import type { Logger } from '../lib/logger.ts';
import { businessModules } from '../modules/index.ts';
import type { Database, Migration } from './database.ts';

// Règle : ne jamais modifier une migration publiée, en ajouter une nouvelle à la suite.
const coreMigrations: Migration[] = [
  {
    id: 'core/001-initial',
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        password_hash TEXT NOT NULL,
        must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
        created_at INTEGER NOT NULL,
        last_login_at INTEGER
      ) STRICT;

      CREATE TABLE sessions (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        elevated_until INTEGER NOT NULL DEFAULT 0,
        user_agent TEXT NOT NULL DEFAULT '',
        ip TEXT NOT NULL DEFAULT ''
      ) STRICT;
      CREATE INDEX sessions_user ON sessions(user_id);
      CREATE INDEX sessions_expiry ON sessions(expires_at);

      CREATE TABLE settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
    `,
  },
];

const allMigrations = () => [...coreMigrations, ...businessModules.flatMap((module) => module.migrations ?? [])];

export const appliedMigrations = (db: Database) =>
  db.all<{ id: string }>('SELECT id FROM schema_migrations ORDER BY rowid').map((row) => row.id);

export function migrate(db: Database, logger: Logger, migrations = allMigrations()) {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL) STRICT`);
  const applied = new Set(appliedMigrations(db));
  const known = new Set(migrations.map((migration) => migration.id));

  for (const id of applied) {
    if (known.has(id)) continue;
    // Socle plus ancien que ses données : continuer pourrait les corrompre.
    if (id.startsWith('core/')) {
      throw new Error(`La base a été créée par une version plus récente (${id}). Restaurez une sauvegarde compatible.`);
    }
    logger.warn('Migration inconnue ignorée (module retiré ?)', { migration: id });
  }

  for (const migration of migrations) {
    if (applied.has(migration.id)) continue;
    db.transaction(() => {
      db.exec(migration.sql);
      db.run('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)', migration.id, Date.now());
    });
    logger.info('Migration appliquée', { migration: migration.id });
  }
}
