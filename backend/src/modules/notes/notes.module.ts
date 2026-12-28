import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { BackendModule } from '../../context.ts';
import type { Database } from '../../db/database.ts';
import { notFound } from '../../lib/errors.ts';
import { idParam, parseInput, trimmed } from '../../lib/validate.ts';
import { currentUser } from '../../middleware/auth.ts';

/**
 * Module d'exemple. Il montre les règles à suivre dans un module métier :
 *   1. toute entrée passe par un schéma strict ;
 *   2. chaque requête SQL filtre sur le propriétaire, donc la note d'autrui est « introuvable » ;
 *   3. les valeurs sont toujours des paramètres SQL, jamais concaténées.
 */

const noteSchema = z.strictObject({
  title: trimmed(120).min(1, 'Titre requis.'),
  body: trimmed(5000).default(''),
});
type NoteInput = z.output<typeof noteSchema>;
type NoteRow = { id: string; title: string; body: string; created_at: number; updated_at: number };

const toNote = (row: NoteRow) => ({
  id: row.id,
  title: row.title,
  body: row.body,
  createdAt: new Date(row.created_at).toISOString(),
  updatedAt: new Date(row.updated_at).toISOString(),
});

const createNotesRepository = (db: Database, now: () => number) => {
  const find = (userId: string, id: string) => {
    const row = db.get<NoteRow>('SELECT * FROM notes WHERE id = ? AND user_id = ?', id, userId);
    if (!row) throw notFound('Note introuvable.');
    return toNote(row);
  };
  return {
    list: (userId: string) =>
      db.all<NoteRow>('SELECT * FROM notes WHERE user_id = ? ORDER BY updated_at DESC LIMIT 200', userId).map(toNote),
    create(userId: string, input: NoteInput) {
      const id = crypto.randomUUID();
      db.run(
        'INSERT INTO notes (id, user_id, title, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        id,
        userId,
        input.title,
        input.body,
        now(),
        now(),
      );
      return find(userId, id);
    },
    update(userId: string, id: string, input: NoteInput) {
      db.run(
        'UPDATE notes SET title = ?, body = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        input.title,
        input.body,
        now(),
        id,
        userId,
      );
      return find(userId, id);
    },
    remove(userId: string, id: string) {
      if (db.run('DELETE FROM notes WHERE id = ? AND user_id = ?', id, userId) === 0)
        throw notFound('Note introuvable.');
    },
  };
};

export const notesModule: BackendModule = {
  id: 'notes',
  migrations: [
    {
      id: 'notes/001-initial',
      sql: `
        CREATE TABLE notes (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          body TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        ) STRICT;
        CREATE INDEX notes_user ON notes(user_id, updated_at);
      `,
    },
  ],
  createRouter({ db, now }) {
    const router = Router();
    const notes = createNotesRepository(db, now);

    router.get('/', (req, res) => {
      res.json({ notes: notes.list(currentUser(req).id) });
    });
    router.post('/', (req, res) => {
      const input = parseInput(noteSchema, req.body);
      res.status(201).json({ note: notes.create(currentUser(req).id, input) });
    });
    router.put('/:id', (req, res) => {
      const { id } = parseInput(idParam, req.params);
      const input = parseInput(noteSchema, req.body);
      res.json({ note: notes.update(currentUser(req).id, id, input) });
    });
    router.delete('/:id', (req, res) => {
      const { id } = parseInput(idParam, req.params);
      notes.remove(currentUser(req).id, id);
      res.status(204).end();
    });
    return router;
  },
};
