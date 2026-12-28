import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';

export type Row = Record<string, unknown>;
export type Migration = { id: string; sql: string };
export type Database = ReturnType<typeof openDatabase>;

/**
 * Seul point de contact avec node:sqlite. Changer de moteur ne demande de modifier que ce fichier.
 * Les appels sont synchrones : une transaction n'est jamais entrelacée avec une autre requête.
 */
export function openDatabase(file: string) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const raw = new DatabaseSync(file);
  if (file !== ':memory:') fs.chmodSync(file, 0o600);
  raw.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);

  const statements = new Map<string, StatementSync>();
  const prepare = (sql: string) => {
    let statement = statements.get(sql);
    if (!statement) {
      statement = raw.prepare(sql);
      statements.set(sql, statement);
    }
    return statement;
  };
  let inTransaction = false;

  return {
    exec: (sql: string) => raw.exec(sql),
    all: <T = Row>(sql: string, ...params: SQLInputValue[]) => prepare(sql).all(...params) as T[],
    get: <T = Row>(sql: string, ...params: SQLInputValue[]) => prepare(sql).get(...params) as T | undefined,
    run: (sql: string, ...params: SQLInputValue[]) => Number(prepare(sql).run(...params).changes),
    /** La fonction doit être synchrone ; toute exception annule l'ensemble. */
    transaction<T>(work: () => T): T {
      if (inTransaction) return work();
      inTransaction = true;
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = work();
        raw.exec('COMMIT');
        return result;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      } finally {
        inTransaction = false;
      }
    },
    /** Copie cohérente de la base, utilisable pendant que l'application tourne. */
    snapshot: (target: string) => {
      raw.prepare('VACUUM INTO ?').run(target);
    },
    close: () => raw.close(),
  };
}
