import http from 'node:http';
import path from 'node:path';
import { describe, expect, onTestFinished, test } from 'vitest';
import { createDataDir, startApp } from './helpers.ts';

const TOKEN = 'jeton-de-test-0123456789abcdef-0123456789';

async function startFakeHost(handler: http.RequestListener) {
  const socketPath = path.join(createDataDir(), 'host.sock');
  const server = http.createServer(handler).listen(socketPath);
  await new Promise((resolve) => server.once('listening', resolve));
  onTestFinished(() => void server.close());
  return { HOST_API_ENABLED: 'true', HOST_API_TOKEN: TOKEN, HOST_API_SOCKET: socketPath };
}

describe('maintenance', () => {
  test('fonctionne sans Host API et refuse les actions', async () => {
    const app = await startApp();
    const admin = await app.admin();
    const status = await admin.get('/api/admin/maintenance/status');
    expect(status.body).toMatchObject({
      backend: { version: '2.0.0' },
      database: { users: 1 },
      host: { state: 'disabled' },
    });
    const update = await admin.post('/api/admin/maintenance/update');
    expect([update.status, update.body.code]).toEqual([503, 'HOST_API_DISABLED']);
  });

  test('exige une ré-authentification pour les actions et les journaux', async () => {
    const app = await startApp();
    const admin = await app.admin({ elevated: false });
    expect((await admin.get('/api/admin/maintenance/status')).status).toBe(200);
    expect((await admin.post('/api/admin/maintenance/update')).body.code).toBe('ELEVATION_REQUIRED');
    expect((await admin.get('/api/admin/maintenance/logs')).body.code).toBe('ELEVATION_REQUIRED');
  });

  test('relaie les actions connues avec le jeton, sans jamais l’exposer', async () => {
    const calls: string[] = [];
    const env = await startFakeHost((req, res) => {
      calls.push(`${req.method} ${req.url} ${req.headers.authorization}`);
      res.end(JSON.stringify({ operation: { state: 'running' } }));
    });
    const app = await startApp({ env });
    const admin = await app.admin();
    const response = await admin.post('/api/admin/maintenance/update');
    expect(response.status).toBe(202);
    expect(calls).toEqual([`POST /update Bearer ${TOKEN}`]);
    expect((await admin.post('/api/admin/maintenance/rm')).status).toBe(400);
    expect((await admin.get('/api/admin/maintenance/logs?service=backend;id')).status).toBe(400);
    const status = await admin.get('/api/admin/maintenance/status');
    expect(JSON.stringify(status.body) + app.logs.join('')).not.toContain(TOKEN);
  });

  test('traduit les erreurs de la Host API', async () => {
    let status = 409;
    const env = await startFakeHost((_req, res) => {
      res.statusCode = status;
      res.end(status === 200 ? 'x'.repeat(2 * 1024 * 1024) : JSON.stringify({ error: 'Occupée' }));
    });
    const app = await startApp({ env });
    const admin = await app.admin();
    expect((await admin.post('/api/admin/maintenance/restart')).status).toBe(409);
    status = 500;
    expect((await admin.post('/api/admin/maintenance/restart')).status).toBe(502);
    status = 200;
    expect((await admin.post('/api/admin/maintenance/restart')).status).toBe(503);
  });

  test('signale une Host API injoignable sans faire échouer la page', async () => {
    const env = { HOST_API_ENABLED: 'true', HOST_API_TOKEN: TOKEN, HOST_API_SOCKET: '/nulle/part.sock' };
    const app = await startApp({ env });
    const status = await (await app.admin()).get('/api/admin/maintenance/status');
    expect([status.status, status.body.host.state]).toEqual([200, 'unreachable']);
  });
});
