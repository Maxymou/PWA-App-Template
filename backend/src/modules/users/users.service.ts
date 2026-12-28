import crypto from 'node:crypto';
import type { BaseContext } from '../../context.ts';
import { AppError, badRequest, conflict, notFound } from '../../lib/errors.ts';
import { hashPassword } from '../../lib/password-hash.ts';
import { checkPassword } from '../../lib/password-policy.ts';
import type { CreateUserInput, UpdateUserInput } from './users.schemas.ts';

export type Role = 'user' | 'admin';

export type UserRow = {
  id: string;
  username: string;
  display_name: string;
  role: Role;
  active: 0 | 1;
  password_hash: string;
  must_change_password: 0 | 1;
  created_at: number;
  last_login_at: number | null;
};

export type PublicUser = ReturnType<typeof toPublicUser>;

/** Seule représentation d'un utilisateur autorisée à sortir de l'API. */
export const toPublicUser = (row: UserRow) => ({
  id: row.id,
  username: row.username,
  displayName: row.display_name,
  role: row.role,
  active: row.active === 1,
  mustChangePassword: row.must_change_password === 1,
  createdAt: new Date(row.created_at).toISOString(),
  lastLoginAt: row.last_login_at === null ? null : new Date(row.last_login_at).toISOString(),
});

export type UserService = ReturnType<typeof createUserService>;

export function createUserService({ db, now }: BaseContext) {
  const findById = (id: string) => db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
  const findByUsername = (username: string) => db.get<UserRow>('SELECT * FROM users WHERE username = ?', username);

  const requireById = (id: string) => {
    const user = findById(id);
    if (!user) throw notFound('Utilisateur introuvable.');
    return user;
  };

  const assertUsernameFree = (username: string, exceptId = '') => {
    const existing = findByUsername(username);
    if (existing && existing.id !== exceptId) {
      const message = 'Cet identifiant existe déjà.';
      throw conflict(message, { username: message });
    }
  };

  const assertPassword = (password: string, username: string, field = 'password') => {
    const problem = checkPassword(password, username);
    if (problem) throw badRequest(problem, { [field]: problem });
  };

  /** À appeler dans la même transaction que la modification qu'elle protège. */
  const assertNotLastAdmin = (user: UserRow) => {
    if (user.role !== 'admin' || user.active === 0) return;
    const others = db.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'admin' AND active = 1 AND id <> ?",
      user.id,
    );
    if (!others?.count) {
      throw new AppError(409, 'LAST_ADMIN', "Impossible : il s'agit du dernier administrateur actif.");
    }
  };

  const revokeSessions = (userId: string, exceptSessionId = '') =>
    db.run('DELETE FROM sessions WHERE user_id = ? AND id <> ?', userId, exceptSessionId);

  return {
    findById,
    findByUsername,
    assertPassword,
    count: () => db.get<{ count: number }>('SELECT COUNT(*) AS count FROM users')?.count ?? 0,
    list: () => db.all<UserRow>('SELECT * FROM users ORDER BY username').map(toPublicUser),

    async create(input: CreateUserInput, { mustChangePassword = true } = {}) {
      assertUsernameFree(input.username);
      const passwordHash = await hashPassword(input.password);
      const id = crypto.randomUUID();
      db.transaction(() => {
        // Revérifié : le hachage est asynchrone, une autre requête a pu passer entre-temps.
        assertUsernameFree(input.username);
        db.run(
          `INSERT INTO users (id, username, display_name, role, active, password_hash, must_change_password, created_at)
           VALUES (?, ?, ?, ?, 1, ?, ?, ?)`,
          id,
          input.username,
          input.displayName,
          input.role,
          passwordHash,
          mustChangePassword ? 1 : 0,
          now(),
        );
      });
      return toPublicUser(requireById(id));
    },

    update(id: string, patch: UpdateUserInput, actorId: string) {
      return db.transaction(() => {
        const user = requireById(id);
        const next = {
          username: patch.username ?? user.username,
          displayName: patch.displayName ?? user.display_name,
          role: patch.role ?? user.role,
          active: patch.active ?? user.active === 1,
        };
        if (id === actorId && !next.active) throw badRequest('Vous ne pouvez pas désactiver votre propre compte.');
        if (next.role !== 'admin' || !next.active) assertNotLastAdmin(user);
        assertUsernameFree(next.username, id);
        db.run(
          'UPDATE users SET username = ?, display_name = ?, role = ?, active = ? WHERE id = ?',
          next.username,
          next.displayName,
          next.role,
          next.active ? 1 : 0,
          id,
        );
        // Un changement de droits prend effet partout, tout de suite.
        if (!next.active || next.role !== user.role) revokeSessions(id);
        return toPublicUser(requireById(id));
      });
    },

    remove(id: string, actorId: string) {
      db.transaction(() => {
        const user = requireById(id);
        if (id === actorId) throw badRequest('Vous ne pouvez pas supprimer votre propre compte.');
        assertNotLastAdmin(user);
        db.run('DELETE FROM users WHERE id = ?', id);
      });
    },

    async setPassword(
      id: string,
      password: string,
      options: { mustChange: boolean; keepSessionId?: string; field?: string },
    ) {
      const user = requireById(id);
      assertPassword(password, user.username, options.field);
      const passwordHash = await hashPassword(password);
      db.transaction(() => {
        db.run(
          'UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?',
          passwordHash,
          options.mustChange ? 1 : 0,
          id,
        );
        revokeSessions(id, options.keepSessionId);
      });
    },
  };
}
