import type { ErrorRequestHandler } from 'express';
import { AppError } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';

/** Traduit les erreurs du parseur de corps HTTP d'Express. */
const fromHttpError = (error: unknown) => {
  const { status, type } = (error ?? {}) as { status?: number; type?: string };
  if (type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'Contenu trop volumineux.');
  if (type === 'entity.parse.failed') return new AppError(400, 'INVALID_JSON', 'JSON invalide.');
  if (status !== undefined && status >= 400 && status < 500)
    return new AppError(status, 'BAD_REQUEST', 'Requête invalide.');
  return null;
};

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (error, req, res, next) => {
    if (res.headersSent) return next(error);
    const known = error instanceof AppError ? error : fromHttpError(error);
    // Le détail d'une erreur imprévue reste dans les journaux ; le client reçoit une référence.
    if (!known) logger.error('Erreur non gérée', { requestId: req.requestId, error });
    res.status(known?.status ?? 500).json({
      error: known?.message ?? 'Une erreur interne est survenue.',
      code: known?.code ?? 'INTERNAL_ERROR',
      ...(known?.fields && { fields: known.fields }),
      requestId: req.requestId,
    });
  };
}
