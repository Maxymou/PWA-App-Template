export type FieldErrors = Record<string, string>;

/** Erreur attendue : son message est destiné à l'utilisateur et peut être renvoyé au client. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: FieldErrors;

  constructor(status: number, code: string, message: string, fields?: FieldErrors) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const badRequest = (message: string, fields?: FieldErrors) =>
  new AppError(400, 'VALIDATION_ERROR', message, fields);
export const notFound = (message = 'Ressource introuvable.') => new AppError(404, 'NOT_FOUND', message);
export const conflict = (message: string, fields?: FieldErrors) => new AppError(409, 'CONFLICT', message, fields);
export const forbidden = (message: string, code = 'FORBIDDEN') => new AppError(403, code, message);
export const unauthorized = (message = 'Authentification requise.', code = 'UNAUTHENTICATED') =>
  new AppError(401, code, message);
