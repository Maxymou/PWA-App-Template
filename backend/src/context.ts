import type { Router } from 'express';
import type { Config } from './config/env.ts';
import type { Database, Migration } from './db/database.ts';
import type { Logger } from './lib/logger.ts';
import type { AuthService } from './modules/auth/auth.service.ts';
import type { CustomizationService } from './modules/customization/customization.service.ts';
import type { UserService } from './modules/users/users.service.ts';

/** Dépendances de base, remplaçables dans les tests. */
export type BaseContext = {
  config: Config;
  db: Database;
  logger: Logger;
  now: () => number;
};

export type AppContext = BaseContext & {
  users: UserService;
  auth: AuthService;
  customization: CustomizationService;
};

/**
 * Module métier. Ses routes sont montées sous /api/<id>, derrière l'authentification,
 * la protection CSRF et la limitation de débit : un module ne peut pas être public par oubli.
 */
export type BackendModule = {
  id: string;
  migrations?: Migration[];
  createRouter: (context: AppContext) => Router;
};
