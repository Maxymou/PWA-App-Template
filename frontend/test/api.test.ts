import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ApiError, api, setApiHandlers } from '../src/lib/api.ts';

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const stubFetch = (...responses: Array<Response | Error>) => {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = responses.shift();
    if (!next) throw new Error('Appel inattendu');
    if (next instanceof Error) throw next;
    return next;
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

beforeEach(() => setApiHandlers({ onElevationRequired: async () => false, onUnauthenticated: () => {} }));

describe('client API', () => {
  test("envoie l'en-tête anti-CSRF et le corps JSON", async () => {
    const fetch = stubFetch(json(200, { ok: true }));
    await expect(api.post('/x', { a: 1 })).resolves.toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith(
      '/api/x',
      expect.objectContaining({
        method: 'POST',
        body: '{"a":1}',
        headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json' },
      }),
    );
  });

  test('conserve le code et les erreurs de champ', async () => {
    stubFetch(json(400, { error: 'Titre requis.', code: 'VALIDATION_ERROR', fields: { title: 'Titre requis.' } }));
    await expect(api.post('/notes', {})).rejects.toMatchObject({ status: 400, fields: { title: 'Titre requis.' } });
  });

  test('distingue une panne réseau ou un proxy en erreur d’un refus', async () => {
    stubFetch(new TypeError('Failed to fetch'), new Response('<html>502</html>', { status: 502 }));
    const network = (await api.get('/x').catch((error) => error)) as ApiError;
    const proxy = (await api.get('/x').catch((error) => error)) as ApiError;
    expect([network.isUnavailable, proxy.isUnavailable]).toEqual([true, true]);
    expect(proxy.message).not.toContain('html');
    expect(new ApiError(403, 'FORBIDDEN', '').isUnavailable).toBe(false);
  });

  test('rejoue la requête une fois après confirmation du mot de passe', async () => {
    const refused = () => json(403, { error: 'Confirmez', code: 'ELEVATION_REQUIRED' });
    setApiHandlers({ onElevationRequired: async () => true });
    const fetch = stubFetch(refused(), json(200, { done: true }));
    await expect(api.delete('/admin/users/1')).resolves.toEqual({ done: true });
    expect(fetch).toHaveBeenCalledTimes(2);

    stubFetch(refused(), refused());
    await expect(api.delete('/admin/users/1')).rejects.toMatchObject({ code: 'ELEVATION_REQUIRED' });
  });

  test('signale une session expirée, mais pas des identifiants erronés', async () => {
    const onUnauthenticated = vi.fn();
    setApiHandlers({ onUnauthenticated });
    stubFetch(
      json(401, { error: 'Identifiants invalides.', code: 'INVALID_CREDENTIALS' }),
      json(401, { error: 'x', code: 'UNAUTHENTICATED' }),
    );
    await api.post('/auth/login', {}).catch(() => {});
    expect(onUnauthenticated).not.toHaveBeenCalled();
    await api.get('/notes').catch(() => {});
    expect(onUnauthenticated).toHaveBeenCalledOnce();
  });
});
