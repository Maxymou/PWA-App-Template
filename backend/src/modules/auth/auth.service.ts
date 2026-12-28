import crypto from 'node:crypto';
import type { BaseContext } from '../../context.ts';
import { badRequest, notFound, unauthorized } from '../../lib/errors.ts';
import { hashPassword, needsRehash, verifyAgainstDecoy, verifyPassword } from '../../lib/password-hash.ts';
import { toPublicUser, type UserRow, type UserService } from '../users/users.service.ts';

type SessionRow = {
  id: string;
  user_id: string;
  created_at: number;
  last_seen_at: number;
  expires_at: number;
  elevated_until: number;
  user_agent: string;
  ip: string;
};

type Client = { ip: string; userAgent: string };

const TOUCH_INTERVAL_MS = 60 * 1000;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

const newToken = () => crypto.randomBytes(32).toString('base64url');
// Seule l'empreinte est stockée : une copie de la base ne permet pas de reprendre une session.
const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export type AuthService = ReturnType<typeof createAuthService>;

export function createAuthService({ config, db, now }: BaseContext, users: UserService) {
  const { ttlMs, idleMs, elevationMs } = config.session;
  let lastPurge = 0;

  const purgeExpired = () => {
    if (now() - lastPurge < PURGE_INTERVAL_MS) return;
    lastPurge = now();
    db.run('DELETE FROM sessions WHERE expires_at <= ? OR last_seen_at <= ?', now(), now() - idleMs);
  };

  const rotate = (sessionId: string, elevatedUntil: number) => {
    const token = newToken();
    db.run(
      'UPDATE sessions SET token_hash = ?, elevated_until = ? WHERE id = ?',
      hashToken(token),
      elevatedUntil,
      sessionId,
    );
    return token;
  };

  const assertCurrentPassword = async (user: UserRow, password: string, field: string) => {
    if (await verifyPassword(password, user.password_hash)) return;
    const message = 'Mot de passe incorrect.';
    throw badRequest(message, { [field]: message });
  };

  return {
    async login(username: string, password: string, client: Client) {
      const user = users.findByUsername(username);
      const valid = user ? await verifyPassword(password, user.password_hash) : await verifyAgainstDecoy(password);
      if (!user || !valid || user.active === 0) {
        // Même réponse dans tous les cas : ne révèle ni l'existence ni l'état du compte.
        throw unauthorized('Identifiants invalides.', 'INVALID_CREDENTIALS');
      }

      const upgradedHash = needsRehash(user.password_hash) ? await hashPassword(password) : null;
      const token = newToken();
      const loggedIn = db.transaction(() => {
        // Le compte a pu être modifié pendant le calcul du hachage.
        const fresh = users.findById(user.id);
        if (!fresh || fresh.active === 0 || fresh.password_hash !== user.password_hash) {
          throw unauthorized('Identifiants invalides.', 'INVALID_CREDENTIALS');
        }
        if (upgradedHash) db.run('UPDATE users SET password_hash = ? WHERE id = ?', upgradedHash, user.id);
        db.run('UPDATE users SET last_login_at = ? WHERE id = ?', now(), user.id);
        db.run(
          `INSERT INTO sessions (id, token_hash, user_id, created_at, last_seen_at, expires_at, user_agent, ip)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          crypto.randomUUID(),
          hashToken(token),
          user.id,
          now(),
          now(),
          now() + ttlMs,
          client.userAgent.slice(0, 256),
          client.ip,
        );
        return { ...fresh, last_login_at: now() };
      });
      purgeExpired();
      return { token, user: toPublicUser(loggedIn) };
    },

    authenticate(token: string) {
      const session = db.get<SessionRow>('SELECT * FROM sessions WHERE token_hash = ?', hashToken(token));
      if (!session) return null;
      if (session.expires_at <= now() || session.last_seen_at <= now() - idleMs) {
        db.run('DELETE FROM sessions WHERE id = ?', session.id);
        return null;
      }
      const user = users.findById(session.user_id);
      if (!user || user.active === 0) return null;
      if (now() - session.last_seen_at > TOUCH_INTERVAL_MS) {
        db.run('UPDATE sessions SET last_seen_at = ? WHERE id = ?', now(), session.id);
      }
      return { user, session: { id: session.id, elevatedUntil: session.elevated_until } };
    },

    logout: (sessionId: string) => db.run('DELETE FROM sessions WHERE id = ?', sessionId),

    /** Ré-authentification avant une action sensible. Le jeton change avec le niveau de privilège. */
    async elevate(user: UserRow, sessionId: string, password: string) {
      await assertCurrentPassword(user, password, 'password');
      const elevatedUntil = now() + elevationMs;
      return { token: rotate(sessionId, elevatedUntil), elevatedUntil };
    },

    async changePassword(user: UserRow, sessionId: string, currentPassword: string, newPassword: string) {
      await assertCurrentPassword(user, currentPassword, 'currentPassword');
      if (currentPassword === newPassword) {
        const message = "Le nouveau mot de passe doit être différent de l'actuel.";
        throw badRequest(message, { newPassword: message });
      }
      await users.setPassword(user.id, newPassword, {
        mustChange: false,
        keepSessionId: sessionId,
        field: 'newPassword',
      });
      return rotate(sessionId, 0);
    },

    listSessions: (userId: string, currentId: string) =>
      db
        .all<SessionRow>(
          'SELECT * FROM sessions WHERE user_id = ? AND expires_at > ? AND last_seen_at > ? ORDER BY last_seen_at DESC',
          userId,
          now(),
          now() - idleMs,
        )
        .map((session) => ({
          id: session.id,
          current: session.id === currentId,
          userAgent: session.user_agent,
          ip: session.ip,
          createdAt: new Date(session.created_at).toISOString(),
          lastSeenAt: new Date(session.last_seen_at).toISOString(),
        })),

    revokeSession(userId: string, sessionId: string) {
      const removed = db.run('DELETE FROM sessions WHERE id = ? AND user_id = ?', sessionId, userId);
      if (removed === 0) throw notFound('Session introuvable.');
    },
  };
}
