import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppContext, BaseContext } from './context.ts';
import { notFound } from './lib/errors.ts';
import { loadSession, requireAuth } from './middleware/auth.ts';
import { errorHandler } from './middleware/errors.ts';
import { createApiLimiter, csrfProtection, requestLog } from './middleware/security.ts';
import { createAuthRouter } from './modules/auth/auth.routes.ts';
import { createAuthService } from './modules/auth/auth.service.ts';
import { createBrandingRouter, createCustomizationRouter } from './modules/customization/customization.routes.ts';
import { createCustomizationService } from './modules/customization/customization.service.ts';
import { businessModules } from './modules/index.ts';
import { createMaintenanceRouter } from './modules/maintenance/maintenance.routes.ts';
import { createUsersRouter } from './modules/users/users.routes.ts';
import { createUserService } from './modules/users/users.service.ts';

export function createContext(base: BaseContext): AppContext {
  const users = createUserService(base);
  return { ...base, users, auth: createAuthService(base, users), customization: createCustomizationService(base) };
}

export function createApp(context: AppContext): Express {
  const { config, db, logger } = context;
  const app = express();

  // Un seul intermédiaire de confiance : le Nginx du conteneur frontend, seul à joindre ce service.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(requestLog(logger));
  app.use(
    helmet({
      // Le backend ne sert que du JSON et des images : aucune ressource active n'est légitime.
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], sandbox: [] },
      },
      // HSTS relève du proxy qui termine le TLS, pas de l'application.
      strictTransportSecurity: false,
    }),
  );

  app.get('/health', (_req, res) => {
    db.get('SELECT 1');
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });
  app.use(createBrandingRouter(context));

  const api = express.Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  api.use(createApiLimiter());
  api.use(csrfProtection(config));
  api.use(express.json({ limit: '32kb' }));
  api.use(loadSession(context));

  api.use('/auth', createAuthRouter(context));
  api.use('/app-customization', createCustomizationRouter(context));
  api.use('/admin/users', createUsersRouter(context));
  api.use('/admin/maintenance', createMaintenanceRouter(context));
  for (const module of businessModules) {
    api.use(`/${module.id}`, requireAuth, module.createRouter(context));
  }
  api.use(() => {
    throw notFound('Route inconnue.');
  });

  app.use('/api', api);
  app.use(() => {
    throw notFound();
  });
  app.use(errorHandler(logger));
  return app;
}
