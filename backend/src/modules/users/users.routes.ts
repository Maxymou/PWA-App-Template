import { Router } from 'express';
import type { AppContext } from '../../context.ts';
import { idParam, parseInput } from '../../lib/validate.ts';
import { currentUser, requireAdmin, requireElevation } from '../../middleware/auth.ts';
import { createUserSchema, resetPasswordSchema, updateUserSchema } from './users.schemas.ts';

export function createUsersRouter({ users, logger }: AppContext) {
  const router = Router();
  router.use(requireAdmin);

  router.get('/', (_req, res) => {
    res.json({ users: users.list() });
  });

  // Toute modification de compte demande une ré-authentification récente.
  router.use(requireElevation);

  router.post('/', async (req, res) => {
    const input = parseInput(createUserSchema, req.body);
    users.assertPassword(input.password, input.username);
    const user = await users.create(input);
    logger.audit('user.created', { actor: currentUser(req).id, target: user.id, role: user.role });
    res.status(201).json({ user });
  });

  router.patch('/:id', (req, res) => {
    const { id } = parseInput(idParam, req.params);
    const patch = parseInput(updateUserSchema, req.body);
    const user = users.update(id, patch, currentUser(req).id);
    logger.audit('user.updated', { actor: currentUser(req).id, target: id, changes: Object.keys(patch) });
    res.json({ user });
  });

  router.delete('/:id', (req, res) => {
    const { id } = parseInput(idParam, req.params);
    users.remove(id, currentUser(req).id);
    logger.audit('user.deleted', { actor: currentUser(req).id, target: id });
    res.status(204).end();
  });

  router.post('/:id/reset-password', async (req, res) => {
    const { id } = parseInput(idParam, req.params);
    const { password } = parseInput(resetPasswordSchema, req.body);
    await users.setPassword(id, password, { mustChange: true });
    logger.audit('user.password_reset', { actor: currentUser(req).id, target: id });
    res.status(204).end();
  });

  return router;
}
