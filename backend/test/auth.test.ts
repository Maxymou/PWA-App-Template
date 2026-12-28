import { describe, expect, test } from 'vitest';
import { ADMIN_PASSWORD, startApp, USER_PASSWORD } from './helpers.ts';

const HOUR = 3_600_000;

describe('connexion', () => {
  test('ouvre une session avec un cookie HttpOnly et SameSite=Strict', async () => {
    const app = await startApp();
    const client = app.client();
    const response = await client.login('  ADMIN ', ADMIN_PASSWORD);

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({ username: 'admin', role: 'admin' });
    expect(JSON.stringify(response.body)).not.toContain('scrypt');
    const cookie = response.headers.get('set-cookie');
    expect(cookie).toMatch(/^app_session=.+HttpOnly/);
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).not.toContain('Secure');
    expect((await client.get('/api/auth/me')).status).toBe(200);
  });

  test('utilise un cookie __Host- Secure derrière un proxy HTTPS', async () => {
    const app = await startApp();
    const response = await app
      .client()
      .post('/api/auth/login', { username: 'admin', password: ADMIN_PASSWORD }, { 'x-forwarded-proto': 'https' });
    expect(response.headers.get('set-cookie')).toMatch(/^__Host-app_session=.+Secure/);
  });

  test('répond pareil pour un compte inconnu, désactivé ou un mauvais mot de passe', async () => {
    const app = await startApp();
    const admin = await app.admin();
    const user = await app.user('zoe');
    await admin.patch(`/api/admin/users/${user.id}`, { active: false });

    const unknown = await app.client().login('fantome', USER_PASSWORD);
    const disabled = await app.client().login('zoe', USER_PASSWORD);
    const wrong = await app.client().login('admin', 'mauvais');
    for (const response of [unknown, disabled, wrong]) {
      expect(response.status).toBe(401);
      expect(response.body).toMatchObject({ error: 'Identifiants invalides.', code: 'INVALID_CREDENTIALS' });
    }
  });

  test('ne révèle pas les comptes existants par le temps de réponse', async () => {
    const app = await startApp();
    const measure = async (username: string) => {
      const times: number[] = [];
      for (let index = 0; index < 5; index += 1) {
        const started = performance.now();
        await app.client(`10.1.${username.length}.${index}`).login(username, 'mauvais');
        times.push(performance.now() - started);
      }
      return times.sort((a, b) => a - b)[2] ?? 0;
    };
    await measure('echauffement');
    const ratio = (await measure('admin')) / (await measure('inconnu'));
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(2);
  });

  test('bloque la force brute sans verrouiller le compte pour les autres adresses', async () => {
    const app = await startApp();
    const attacker = app.client('203.0.113.9');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await attacker.login('admin', 'mauvais')).status).toBe(401);
    }
    expect((await attacker.login('admin', ADMIN_PASSWORD)).status).toBe(429);
    expect((await app.client('10.0.0.5').login('admin', ADMIN_PASSWORD)).status).toBe(200);
  });

  test('une rafale simultanée ne contourne pas la limite', async () => {
    const app = await startApp();
    const attacker = app.client('203.0.113.10');
    const responses = await Promise.all(Array.from({ length: 20 }, () => attacker.login('admin', 'mauvais')));
    expect(responses.filter((response) => response.status === 401)).toHaveLength(5);
  });

  test('refuse les entrées mal formées sans erreur serveur', async () => {
    const app = await startApp();
    for (const body of [{}, { username: ['admin'], password: 'x' }, { username: 'admin', password: { $ne: '' } }, []]) {
      expect((await app.client().post('/api/auth/login', body)).status).toBe(400);
    }
    const malformed = await app.client().get('/api/auth/me', { cookie: 'a=%E0%A4%A; app_session=%' });
    expect(malformed.status).toBe(401);
  });
});

describe('sessions', () => {
  test('la déconnexion révoque la session côté serveur', async () => {
    const app = await startApp();
    const client = app.client();
    await client.login('admin', ADMIN_PASSWORD);
    const stolen = `app_session=${client.cookies.get('app_session')}`;
    expect((await client.post('/api/auth/logout')).status).toBe(204);
    expect((await app.client().get('/api/auth/me', { cookie: stolen })).status).toBe(401);
  });

  test('expire après inactivité', async () => {
    const app = await startApp({ env: { SESSION_IDLE_HOURS: '2' } });
    const client = await app.admin();
    app.advance(1.5 * HOUR);
    expect((await client.get('/api/auth/me')).status).toBe(200);
    app.advance(1.5 * HOUR);
    expect((await client.get('/api/auth/me')).status).toBe(200);
    app.advance(2.1 * HOUR);
    expect((await client.get('/api/auth/me')).status).toBe(401);
  });

  test('expire à la durée maximale même si elle est active', async () => {
    const app = await startApp({ env: { SESSION_TTL_HOURS: '3', SESSION_IDLE_HOURS: '2' } });
    const client = await app.admin();
    for (let index = 0; index < 2; index += 1) {
      app.advance(1.4 * HOUR);
      expect((await client.get('/api/auth/me')).status).toBe(200);
    }
    app.advance(0.3 * HOUR);
    expect((await client.get('/api/auth/me')).status).toBe(401);
  });

  test('ne stocke jamais le jeton en clair', async () => {
    const app = await startApp();
    const client = await app.admin();
    const token = client.cookies.get('app_session') ?? '';
    expect(token.length).toBeGreaterThan(40);
    expect(JSON.stringify(app.context.db.all('SELECT * FROM sessions'))).not.toContain(token);
  });

  test('liste et révoque ses propres sessions seulement', async () => {
    const app = await startApp();
    const user = await app.user('lea');
    const phone = app.client();
    await phone.login('lea', USER_PASSWORD);
    const { sessions } = (await user.get('/api/auth/sessions')).body;
    expect(sessions).toHaveLength(2);
    const other = sessions.find((session: { current: boolean }) => !session.current);

    const intruder = await app.user('max');
    expect((await intruder.delete(`/api/auth/sessions/${other.id}`)).status).toBe(404);
    expect((await user.delete(`/api/auth/sessions/${other.id}`)).status).toBe(204);
    expect((await phone.get('/api/auth/me')).status).toBe(401);
  });
});

describe('mot de passe', () => {
  test('le changement révoque les autres sessions et renouvelle le jeton', async () => {
    const app = await startApp();
    const user = await app.user('lea');
    const other = app.client();
    await other.login('lea', USER_PASSWORD);
    const before = user.cookies.get('app_session');

    const newPassword = 'nouvelle-phrase-solide-3';
    const response = await user.post('/api/auth/password', { currentPassword: USER_PASSWORD, newPassword });
    expect(response.status).toBe(204);
    expect(user.cookies.get('app_session')).not.toBe(before);
    expect((await user.get('/api/auth/me')).status).toBe(200);
    expect((await other.get('/api/auth/me')).status).toBe(401);
    expect((await app.client().login('lea', USER_PASSWORD)).status).toBe(401);
    expect((await app.client().login('lea', newPassword)).status).toBe(200);
  });

  test('refuse un mot de passe faible ou un mot de passe actuel erroné', async () => {
    const app = await startApp();
    const user = await app.user('lea');
    const change = (currentPassword: string, newPassword: string) =>
      user.post('/api/auth/password', { currentPassword, newPassword });
    expect((await change('mauvais', 'nouvelle-phrase-solide-3')).body.fields).toHaveProperty('currentPassword');
    expect((await change(USER_PASSWORD, 'court')).body.fields).toHaveProperty('newPassword');
    expect((await change(USER_PASSWORD, USER_PASSWORD)).status).toBe(400);
  });

  test('un mot de passe temporaire bloque tout sauf son changement', async () => {
    const app = await startApp();
    const admin = await app.admin();
    await admin.post('/api/admin/users', { username: 'noa', password: USER_PASSWORD });
    const noa = app.client();
    expect((await noa.login('noa', USER_PASSWORD)).body.user.mustChangePassword).toBe(true);
    expect((await noa.get('/api/notes')).body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    await noa.post('/api/auth/password', { currentPassword: USER_PASSWORD, newPassword: 'nouvelle-phrase-solide-3' });
    expect((await noa.get('/api/notes')).status).toBe(200);
  });

  test("l'élévation renouvelle le jeton et expire", async () => {
    const app = await startApp();
    const admin = await app.admin({ elevated: false });
    const before = admin.cookies.get('app_session');
    const create = () => admin.post('/api/admin/users', { username: 'x' });
    expect((await create()).body.code).toBe('ELEVATION_REQUIRED');
    expect((await admin.post('/api/auth/elevate', { password: 'mauvais' })).status).toBe(400);
    expect((await admin.post('/api/auth/elevate', { password: ADMIN_PASSWORD })).status).toBe(200);
    expect(admin.cookies.get('app_session')).not.toBe(before);
    expect((await create()).body.code).toBe('VALIDATION_ERROR');
    app.advance(11 * 60_000);
    expect((await create()).body.code).toBe('ELEVATION_REQUIRED');
  });
});
