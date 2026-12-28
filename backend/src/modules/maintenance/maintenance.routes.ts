import { Router } from 'express';
import { z } from 'zod';
import { appVersion } from '../../config/app-identity.ts';
import type { AppContext } from '../../context.ts';
import { AppError } from '../../lib/errors.ts';
import { parseInput } from '../../lib/validate.ts';
import { currentUser, requireAdmin, requireElevation } from '../../middleware/auth.ts';
import { createHostClient } from './host-client.ts';

const actionParam = z.strictObject({
  action: z.enum(['check', 'update', 'restart', 'backup'], { error: 'Action inconnue.' }),
});
const logsQuery = z.strictObject({
  service: z.enum(['frontend', 'backend'], { error: 'Service inconnu.' }).default('backend'),
  lines: z.coerce.number().int().min(10).max(1000).default(200),
});

export function createMaintenanceRouter({ config, db, logger }: AppContext) {
  const router = Router();
  const host = createHostClient(config);
  router.use(requireAdmin);

  router.get('/status', async (_req, res) => {
    const database = db.get(`
      SELECT (SELECT COUNT(*) FROM users) AS users,
             (SELECT COUNT(*) FROM sessions) AS sessions,
             (SELECT page_count * page_size FROM pragma_page_count(), pragma_page_size()) AS sizeBytes`);
    const hostStatus = host.enabled
      ? await host.call('GET', '/status').then(
          (details) => ({ state: 'ok', details }),
          (error: unknown) => ({
            state: 'unreachable',
            error: error instanceof AppError ? error.message : 'Erreur inconnue.',
          }),
        )
      : { state: 'disabled' };
    res.json({
      backend: {
        version: appVersion,
        revision: config.revision,
        environment: config.environment,
        nodeVersion: process.version,
        uptimeSeconds: Math.round(process.uptime()),
        memoryBytes: process.memoryUsage().rss,
      },
      database,
      host: hostStatus,
    });
  });

  // Consultable sans nouvelle confirmation : une mise à jour peut durer plus que l'élévation.
  router.get('/operation', async (_req, res) => {
    res.json(await host.call('GET', '/operation'));
  });

  router.use(requireElevation);

  router.get('/logs', async (req, res) => {
    const { service, lines } = parseInput(logsQuery, req.query);
    res.json(await host.call('GET', `/logs?service=${service}&lines=${lines}`));
  });

  router.post('/:action', async (req, res) => {
    const { action } = parseInput(actionParam, req.params);
    const result = await host.call('POST', `/${action}`);
    logger.audit(`maintenance.${action}`, { actor: currentUser(req).id });
    res.status(202).json(result);
  });

  return router;
}
