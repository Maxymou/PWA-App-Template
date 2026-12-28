import { describe, expect, test } from 'vitest';
import { ADMIN_PASSWORD, startApp } from './helpers.ts';

describe('protections HTTP', () => {
  test('refuse les requêtes intersites', async () => {
    const app = await startApp();
    const body = { username: 'admin', password: ADMIN_PASSWORD };
    const attempt = (headers: Record<string, string>) => app.client().post('/api/auth/login', body, headers);
    expect((await attempt({ 'x-requested-with': '' })).body.code).toBe('CSRF_REJECTED');
    expect((await attempt({ origin: 'https://pirate.example' })).body.code).toBe('CSRF_REJECTED');
    expect((await attempt({ origin: 'null' })).body.code).toBe('CSRF_REJECTED');
    expect((await attempt({ 'sec-fetch-site': 'cross-site' })).body.code).toBe('CSRF_REJECTED');
    expect((await attempt({ origin: app.origin, 'sec-fetch-site': 'same-origin' })).status).toBe(200);
  });

  test("n'autorise aucune origine CORS et n'autorise pas la mise en cache", async () => {
    const app = await startApp();
    const response = await app.client().get('/api/app-customization', { origin: 'https://pirate.example' });
    expect(response.headers.get('access-control-allow-origin')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-powered-by')).toBeNull();
  });

  test('borne la taille des requêtes et rejette le JSON invalide', async () => {
    const app = await startApp();
    const client = app.client();
    const large = await client.post('/api/auth/login', { username: 'a'.repeat(40_000), password: 'x' });
    expect(large.status).toBe(413);
    const invalid = await client.request('POST', '/api/auth/login', Buffer.from('{oups'), {
      'content-type': 'application/json',
    });
    expect(invalid.body.code).toBe('INVALID_JSON');
  });

  test('limite le débit par adresse', async () => {
    const app = await startApp();
    const client = app.client('198.51.100.7');
    const statuses: number[] = [];
    for (let batch = 0; batch < 13; batch += 1) {
      const responses = await Promise.all(Array.from({ length: 50 }, () => client.get('/api/inconnue')));
      statuses.push(...responses.map((response) => response.status));
    }
    expect(statuses.filter((status) => status === 404)).toHaveLength(600);
    expect(statuses.filter((status) => status === 429)).toHaveLength(50);
    expect((await app.client('198.51.100.8').get('/api/inconnue')).status).toBe(404);
  });

  test('ne divulgue pas une erreur interne, mais la journalise', async () => {
    const app = await startApp();
    const user = await app.user('lea');
    app.context.db.exec('DROP TABLE notes');
    const response = await user.get('/api/notes');
    expect(response.status).toBe(500);
    expect(response.body.error).toBe('Une erreur interne est survenue.');
    expect(JSON.stringify(response.body)).not.toContain('notes');
    expect(app.logs.join('')).toContain('no such table: notes');
    expect(app.logs.join('')).toContain(response.body.requestId);
  });

  test("n'écrit aucun mot de passe ni jeton dans les journaux", async () => {
    const app = await startApp();
    const admin = await app.admin();
    await app.client().login('admin', 'tentative-secrete');
    const logs = app.logs.join('');
    expect(logs).toContain('audit:auth.login');
    for (const secret of [ADMIN_PASSWORD, 'tentative-secrete', admin.cookies.get('app_session') ?? '?']) {
      expect(logs).not.toContain(secret);
    }
  });
});
