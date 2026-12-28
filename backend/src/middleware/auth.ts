import type { Request, RequestHandler, Response } from 'express';
import type { Config } from '../config/env.ts';
import type { AppContext } from '../context.ts';
import { forbidden, unauthorized } from '../lib/errors.ts';
import type { UserRow } from '../modules/users/users.service.ts';

type RequestAuth = { user: UserRow; session: { id: string; elevatedUntil: number }; now: number };

declare global {
  namespace Express {
    interface Request {
      auth?: RequestAuth;
      requestId?: string;
    }
  }
}

const isSecure = (req: Request, config: Config) =>
  config.session.cookieSecure === 'auto' ? req.secure : config.session.cookieSecure === 'true';

// Le préfixe __Host- interdit à un sous-domaine voisin de déposer ce cookie.
const cookieName = (req: Request, config: Config) =>
  isSecure(req, config) ? `__Host-${config.session.cookieName}` : config.session.cookieName;

const readCookie = (header: string | undefined, name: string) => {
  for (const part of header?.split(';') ?? []) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === name) return part.slice(separator + 1).trim();
  }
  return null;
};

export function setSessionCookie(req: Request, res: Response, config: Config, token: string) {
  res.cookie(cookieName(req, config), token, {
    httpOnly: true,
    secure: isSecure(req, config),
    sameSite: 'strict',
    path: '/',
    maxAge: config.session.ttlMs,
  });
}

export function clearSessionCookie(req: Request, res: Response, config: Config) {
  res.clearCookie(cookieName(req, config), {
    httpOnly: true,
    secure: isSecure(req, config),
    sameSite: 'strict',
    path: '/',
  });
}

/** Attache la session à la requête, sans rien exiger. */
export function loadSession({ config, auth, now }: AppContext): RequestHandler {
  return (req, _res, next) => {
    const token = readCookie(req.headers.cookie, cookieName(req, config));
    const result = token ? auth.authenticate(token) : null;
    if (result) req.auth = { ...result, now: now() };
    next();
  };
}

export const currentAuth = (req: Request): RequestAuth => {
  if (!req.auth) throw unauthorized();
  return req.auth;
};
export const currentUser = (req: Request) => currentAuth(req).user;

/** Session valide, y compris si le mot de passe doit encore être changé. */
export const requireSession: RequestHandler = (req, _res, next) => {
  currentAuth(req);
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (currentUser(req).must_change_password === 1) {
    throw forbidden('Vous devez changer votre mot de passe.', 'PASSWORD_CHANGE_REQUIRED');
  }
  next();
};

export const requireAdmin: RequestHandler = (req, res, next) =>
  requireAuth(req, res, () => {
    if (currentUser(req).role !== 'admin') throw forbidden('Accès administrateur requis.');
    next();
  });

/** À placer après requireAuth ou requireAdmin. */
export const requireElevation: RequestHandler = (req, _res, next) => {
  const { session, now } = currentAuth(req);
  if (session.elevatedUntil <= now) {
    throw forbidden('Confirmez votre mot de passe pour continuer.', 'ELEVATION_REQUIRED');
  }
  next();
};
