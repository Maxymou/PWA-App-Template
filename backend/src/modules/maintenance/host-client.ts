import http from 'node:http';
import type { Config } from '../../config/env.ts';
import { AppError } from '../../lib/errors.ts';

const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;

export type HostClient = ReturnType<typeof createHostClient>;

/** Client de la Host API facultative, jointe par un socket Unix monté dans le conteneur. */
export function createHostClient({ hostApi }: Config) {
  const unavailable = () =>
    new AppError(503, 'HOST_API_UNAVAILABLE', 'La Host API ne répond pas. Vérifiez son service sur le serveur.');

  const call = (method: 'GET' | 'POST', path: string): Promise<unknown> => {
    if (!hostApi.enabled) {
      return Promise.reject(
        new AppError(503, 'HOST_API_DISABLED', "La Host API n'est pas activée sur cette installation."),
      );
    }
    return new Promise((resolve, reject) => {
      const request = http.request(
        {
          socketPath: hostApi.socketPath,
          method,
          path,
          headers: { authorization: `Bearer ${hostApi.token}`, host: 'host-api' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
        (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          response.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > MAX_RESPONSE_BYTES) request.destroy(new Error('Réponse trop volumineuse'));
            else chunks.push(chunk);
          });
          response.on('error', () => reject(unavailable()));
          response.on('end', () => {
            try {
              const payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { error?: string };
              const status = response.statusCode ?? 500;
              if (status < 300) resolve(payload);
              else if (status === 409)
                reject(new AppError(409, 'OPERATION_RUNNING', payload.error ?? 'Opération en cours.'));
              else reject(new AppError(502, 'HOST_API_ERROR', payload.error ?? 'Erreur de la Host API.'));
            } catch {
              reject(unavailable());
            }
          });
        },
      );
      request.on('error', () => reject(unavailable()));
      request.end();
    });
  };

  return { enabled: hostApi.enabled, call };
}
