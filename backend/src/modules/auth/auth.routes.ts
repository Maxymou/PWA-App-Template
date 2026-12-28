import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../../context.ts';
import { AppError } from '../../lib/errors.ts';
import { idParam, parseInput } from '../../lib/validate.ts';
import {
  clearSessionCookie,
  currentAuth,
  currentUser,
  requireAuth,
  requireSession,
  setSessionCookie,
} from '../../middleware/auth.ts';
import { createPasswordLimiters } from '../../middleware/security.ts';
import { toPublicUser } from '../users/users.service.ts';

const password = z
  .string({ error: 'Mot de passe requis.' })
  .min(1, 'Mot de passe requis.')
  .max(1024, 'Mot de passe trop long.');
const loginSchema = z.strictObject({
  username: z
    .string({ error: 'Identifiant requis.' })
    .trim()
    .toLowerCase()
    .min(1, 'Identifiant requis.')
    .max(64, 'Identifiant trop long.'),
  password,
});
const elevateSchema = z.strictObject({ password });
const changePasswordSchema = z.strictObject({ currentPassword: password, newPassword: password });

export function createAuthRouter({ auth, config, logger }: AppContext) {
  const router = Router();
  // Compteurs communs : on ne contourne pas la limite de connexion en passant par /elevate.
  const passwordLimiters = createPasswordLimiters();

  router.post('/login', ...passwordLimiters, async (req, res) => {
    const input = parseInput(loginSchema, req.body);
    try {
      const { token, user } = await auth.login(input.username, input.password, {
        ip: req.ip ?? '',
        userAgent: req.get('user-agent') ?? '',
      });
      // Une session déjà ouverte dans ce navigateur est remplacée, jamais réutilisée.
      if (req.auth) auth.logout(req.auth.session.id);
      setSessionCookie(req, res, config, token);
      logger.audit('auth.login', { userId: user.id, ip: req.ip });
      res.json({ user, elevatedUntil: null });
    } catch (error) {
      if (error instanceof AppError) logger.audit('auth.login_failed', { username: input.username, ip: req.ip });
      throw error;
    }
  });

  router.get('/me', requireSession, (req, res) => {
    const { user, session, now } = currentAuth(req);
    res.json({
      user: toPublicUser(user),
      elevatedUntil: session.elevatedUntil > now ? new Date(session.elevatedUntil).toISOString() : null,
    });
  });

  // Sans session, la déconnexion réussit aussi : le résultat voulu est déjà atteint.
  router.post('/logout', (req, res) => {
    if (req.auth) {
      auth.logout(req.auth.session.id);
      logger.audit('auth.logout', { userId: req.auth.user.id });
    }
    clearSessionCookie(req, res, config);
    res.status(204).end();
  });

  router.post('/password', requireSession, ...passwordLimiters, async (req, res) => {
    const { user, session } = currentAuth(req);
    const input = parseInput(changePasswordSchema, req.body);
    const token = await auth.changePassword(user, session.id, input.currentPassword, input.newPassword);
    setSessionCookie(req, res, config, token);
    logger.audit('auth.password_changed', { userId: user.id });
    res.status(204).end();
  });

  router.post('/elevate', requireAuth, ...passwordLimiters, async (req, res) => {
    const { user, session } = currentAuth(req);
    const input = parseInput(elevateSchema, req.body);
    const { token, elevatedUntil } = await auth.elevate(user, session.id, input.password);
    setSessionCookie(req, res, config, token);
    logger.audit('auth.elevated', { userId: user.id });
    res.json({ elevatedUntil: new Date(elevatedUntil).toISOString() });
  });

  router.get('/sessions', requireAuth, (req, res) => {
    const { user, session } = currentAuth(req);
    res.json({ sessions: auth.listSessions(user.id, session.id) });
  });

  router.delete('/sessions/:id', requireAuth, (req, res) => {
    const { id } = parseInput(idParam, req.params);
    auth.revokeSession(currentUser(req).id, id);
    logger.audit('auth.session_revoked', { userId: currentUser(req).id });
    res.status(204).end();
  });

  return router;
}
