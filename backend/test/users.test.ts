import { describe, expect, test } from 'vitest';
import { ADMIN_PASSWORD, startApp, USER_PASSWORD } from './helpers.ts';

describe('autorisations', () => {
  const adminRoutes: Array<[string, string]> = [
    ['GET', '/api/admin/users'],
    ['POST', '/api/admin/users'],
    ['PATCH', '/api/admin/users/0'],
    ['DELETE', '/api/admin/users/0'],
    ['POST', '/api/admin/users/0/reset-password'],
    ['PATCH', '/api/app-customization'],
    ['POST', '/api/app-customization/reset'],
    ['PUT', '/api/app-customization/logo'],
    ['DELETE', '/api/app-customization/icon'],
    ['GET', '/api/admin/maintenance/status'],
    ['GET', '/api/admin/maintenance/operation'],
    ['GET', '/api/admin/maintenance/logs'],
    ['POST', '/api/admin/maintenance/update'],
    ['POST', '/api/admin/maintenance/restart'],
  ];

  test('les routes administratives refusent les anonymes (401) et les utilisateurs (403)', async () => {
    const app = await startApp();
    const anonymous = app.client();
    const user = await app.user('lea');
    for (const [method, url] of adminRoutes) {
      expect((await anonymous.request(method, url)).status, `${method} ${url}`).toBe(401);
      const response = await user.request(method, url);
      expect(response.status, `${method} ${url}`).toBe(403);
      expect(response.body.code).toBe('FORBIDDEN');
    }
  });

  test('un retrait du rôle admin prend effet immédiatement', async () => {
    const app = await startApp();
    const admin = await app.admin();
    const second = await app.user('second', 'admin');
    expect((await second.get('/api/admin/users')).status).toBe(200);
    await admin.patch(`/api/admin/users/${second.id}`, { role: 'user' });
    expect((await second.get('/api/admin/users')).status).toBe(401);
  });
});

describe('gestion des utilisateurs', () => {
  test('crée, modifie, réinitialise et supprime un compte', async () => {
    const app = await startApp();
    const admin = await app.admin();
    const created = await admin.post('/api/admin/users', {
      username: 'Lea.B',
      displayName: 'Léa',
      password: USER_PASSWORD,
    });
    expect(created.status).toBe(201);
    expect(created.body.user).toMatchObject({
      username: 'lea.b',
      role: 'user',
      active: true,
      mustChangePassword: true,
    });

    const url = `/api/admin/users/${created.body.user.id}`;
    expect((await admin.patch(url, { displayName: 'Léa B.' })).body.user.displayName).toBe('Léa B.');
    expect((await admin.post(`${url}/reset-password`, { password: 'autre-phrase-secrete-5' })).status).toBe(204);
    expect((await app.client().login('lea.b', 'autre-phrase-secrete-5')).status).toBe(200);
    expect((await admin.delete(url)).status).toBe(204);
    expect((await admin.delete(url)).status).toBe(404);
  });

  test('un doublon est refusé sans bloquer le service (régression S-01)', async () => {
    const app = await startApp();
    const admin = await app.admin();
    const duplicate = await admin.post('/api/admin/users', { username: 'admin', password: USER_PASSWORD });
    expect(duplicate.status).toBe(409);
    expect((await admin.get('/api/auth/me')).status).toBe(200);
    expect((await app.client().login('admin', ADMIN_PASSWORD)).status).toBe(200);
  });

  test('deux créations simultanées du même identifiant ne créent qu’un compte', async () => {
    const app = await startApp();
    const admin = await app.admin();
    const body = { username: 'jumeau', password: USER_PASSWORD };
    const responses = await Promise.all([admin.post('/api/admin/users', body), admin.post('/api/admin/users', body)]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  });

  test('protège le dernier administrateur actif', async () => {
    const app = await startApp();
    const admin = await app.admin();
    const me = (await admin.get('/api/auth/me')).body.user.id;
    expect((await admin.patch(`/api/admin/users/${me}`, { role: 'user' })).body.code).toBe('LAST_ADMIN');
    expect((await admin.patch(`/api/admin/users/${me}`, { active: false })).status).toBe(400);
    expect((await admin.delete(`/api/admin/users/${me}`)).status).toBe(400);
    // Un administrateur désactivé ne compte pas.
    const second = await app.user('second', 'admin');
    await admin.patch(`/api/admin/users/${second.id}`, { active: false });
    expect((await admin.patch(`/api/admin/users/${me}`, { role: 'user' })).body.code).toBe('LAST_ADMIN');
  });

  test('refuse les champs inconnus, les rôles invalides et les mots de passe faibles', async () => {
    const app = await startApp();
    const admin = await app.admin();
    const create = (body: object) =>
      admin.post('/api/admin/users', { username: 'lea', password: USER_PASSWORD, ...body });
    expect((await create({ passwordHash: 'x' })).status).toBe(400);
    expect((await create({ role: 'root' })).status).toBe(400);
    expect((await create({ username: '<script>' })).status).toBe(400);
    expect((await create({ password: 'password1234' })).body.fields).toHaveProperty('password');
    expect((await create({ username: 'gertrude', password: 'gertrude-2026!' })).status).toBe(400);
  });
});

describe("module d'exemple", () => {
  test('une note est invisible et intouchable pour un autre utilisateur, même administrateur', async () => {
    const app = await startApp();
    const owner = await app.user('lea');
    const { note } = (await owner.post('/api/notes', { title: "'); DROP TABLE notes;--", body: '<b>x</b>' })).body;
    expect(note.title).toBe("'); DROP TABLE notes;--");

    for (const intruder of [await app.user('max'), await app.admin()]) {
      expect((await intruder.get('/api/notes')).body.notes).toEqual([]);
      expect((await intruder.put(`/api/notes/${note.id}`, { title: 'piraté' })).status).toBe(404);
      expect((await intruder.delete(`/api/notes/${note.id}`)).status).toBe(404);
    }
    expect((await owner.put(`/api/notes/${note.id}`, { title: 'Courses' })).body.note.title).toBe('Courses');
    expect((await owner.delete(`/api/notes/${note.id}`)).status).toBe(204);
  });
});
