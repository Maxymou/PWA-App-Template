export type FieldErrors = Record<string, string>;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: FieldErrors;

  constructor(status: number, code: string, message: string, fields: FieldErrors = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  /** Serveur injoignable ou en cours de redémarrage, par opposition à un refus. */
  get isUnavailable() {
    return this.status === 0 || this.status === 502 || this.status === 503 || this.status === 504;
  }
}

type Handlers = {
  /** Demande le mot de passe à l'utilisateur ; vrai s'il a été confirmé. */
  onElevationRequired: () => Promise<boolean>;
  onUnauthenticated: () => void;
};

const handlers: Handlers = { onElevationRequired: async () => false, onUnauthenticated: () => {} };
export const setApiHandlers = (next: Partial<Handlers>) => Object.assign(handlers, next);

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Une erreur inattendue est survenue.';

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const isFile = body instanceof Blob;
  try {
    return await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(body !== undefined && { 'Content-Type': isFile ? body.type : 'application/json' }),
      },
      body: body === undefined || isFile ? (body as Blob | undefined) : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Le serveur est injoignable. Vérifiez votre connexion.');
  }
}

async function toError(response: Response) {
  const payload = await response.json().catch(() => null);
  if (typeof payload?.code === 'string') {
    return new ApiError(response.status, payload.code, payload.error, payload.fields);
  }
  // Réponse d'un intermédiaire (Nginx, proxy) et non de l'API.
  const message = response.status >= 500 ? 'Le serveur est momentanément indisponible.' : 'La requête a été refusée.';
  return new ApiError(response.status, 'HTTP', message);
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response = await send(method, path, body);
  if (!response.ok) {
    let error = await toError(response);
    if (error.code === 'ELEVATION_REQUIRED' && (await handlers.onElevationRequired())) {
      response = await send(method, path, body);
      if (!response.ok) error = await toError(response);
    }
    if (!response.ok) {
      if (error.code === 'UNAUTHENTICATED') handlers.onUnauthenticated();
      throw error;
    }
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Client unique de l'API : chaque appel passe par ici pour la sécurité et la gestion des erreurs. */
export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T = void>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T = void>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T = void>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T = void>(path: string) => request<T>('DELETE', path),
};
