import crypto from 'node:crypto';
import type { Request, RequestHandler } from 'express';
import { ipKeyGenerator, type Options, rateLimit } from 'express-rate-limit';
import type { Config } from '../config/env.ts';
import { AppError, forbidden } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';

const MINUTE = 60 * 1000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const hostnameOf = (value: string) => {
  try {
    return new URL(value).hostname;
  } catch {
    return null;
  }
};

const isAllowedOrigin = (origin: string, req: Request, config: Config) => {
  // « null » (iframe isolée, fichier local) n'est pas une URL : la requête est refusée.
  const hostname = hostnameOf(origin);
  return hostname !== null && (hostname === req.hostname || hostname === config.publicUrl?.hostname);
};

/**
 * Protection CSRF, en complément du cookie SameSite=Strict : un autre site ne peut pas
 * ajouter X-Requested-With sans CORS, et l'API n'autorise aucune origine tierce.
 */
export function csrfProtection(config: Config): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const { origin } = req.headers;
    const site = req.get('sec-fetch-site');
    const sameOrigin = origin === undefined || isAllowedOrigin(origin, req, config);
    const sameSite = site === undefined || site === 'same-origin';
    if (req.get('x-requested-with') !== 'XMLHttpRequest' || !sameOrigin || !sameSite) {
      throw forbidden('Requête refusée : origine non autorisée.', 'CSRF_REJECTED');
    }
    next();
  };
}

const limiter = (options: Partial<Options>, message: string) =>
  rateLimit({
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => {
      throw new AppError(429, 'RATE_LIMITED', message);
    },
    ...options,
  });

const clientIp = (req: Request) => ipKeyGenerator(req.ip ?? 'inconnue');
const attemptedUser = (req: Request) =>
  String(req.auth?.user.username ?? req.body?.username ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 64);

export const createApiLimiter = () =>
  limiter({ windowMs: MINUTE, limit: 600, keyGenerator: clientIp }, 'Trop de requêtes. Patientez une minute.');

/**
 * Limites sur les vérifications de mot de passe. Seuls les échecs comptent.
 * La limite stricte vise le couple compte + adresse : un tiers ne peut pas verrouiller
 * facilement le compte d'un autre. La limite par compte, plus haute, freine les attaques réparties.
 */
export function createPasswordLimiters(): RequestHandler[] {
  const message = 'Trop de tentatives. Réessayez dans quelques minutes.';
  const failuresOnly = { skipSuccessfulRequests: true };
  return [
    limiter({ ...failuresOnly, windowMs: 15 * MINUTE, limit: 40, keyGenerator: clientIp }, message),
    limiter(
      {
        ...failuresOnly,
        windowMs: 15 * MINUTE,
        limit: 5,
        keyGenerator: (req) => `${clientIp(req)}|${attemptedUser(req)}`,
      },
      message,
    ),
    limiter({ ...failuresOnly, windowMs: 60 * MINUTE, limit: 100, keyGenerator: attemptedUser }, message),
  ];
}

export function requestLog(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const started = performance.now();
    req.requestId = crypto.randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    // Le chemin est figé ici, sans la chaîne de requête qui peut contenir des données.
    const { path } = req;
    res.on('finish', () => {
      const level = res.statusCode >= 500 ? 'error' : path === '/health' ? 'debug' : 'info';
      logger[level]('requête', {
        requestId: req.requestId,
        method: req.method,
        path,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - started),
        ip: req.ip,
        userId: req.auth?.user.id,
      });
    });
    next();
  };
}
