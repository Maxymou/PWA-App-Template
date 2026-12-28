import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { onTestFinished } from 'vitest';
import { createApp } from '../src/app.ts';
import { bootstrap } from '../src/bootstrap.ts';
import { loadConfig } from '../src/config/env.ts';
import { createLogger } from '../src/lib/logger.ts';

export const ADMIN_PASSWORD = 'correct-horse-battery-9';
export const USER_PASSWORD = 'violet-tracteur-lune-7';

export function createDataDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-backend-'));
  onTestFinished(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

type StartOptions = { env?: NodeJS.ProcessEnv; dir?: string };

export async function startApp({ env = {}, dir = createDataDir() }: StartOptions = {}) {
  const logs: string[] = [];
  let offset = 0;
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: path.join(dir, 'data'),
    RUNTIME_PATH: path.join(dir, 'runtime'),
    ADMIN_PASSWORD,
    ...env,
  });
  const logger = createLogger('debug', (line) => logs.push(line));
  const context = await bootstrap(config, logger, () => Date.now() + offset);
  const server = createApp(context).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
    context.db.close();
  });
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** Client HTTP qui conserve ses cookies, comme un navigateur. */
  const client = (ip = '10.0.0.1') => {
    const cookies = new Map<string, string>();
    const request = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
      const binary = Buffer.isBuffer(body);
      const response = await fetch(origin + url, {
        method,
        redirect: 'manual',
        headers: {
          'x-requested-with': 'XMLHttpRequest',
          'x-forwarded-for': ip,
          cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
          ...(body !== undefined && !binary && { 'content-type': 'application/json' }),
          ...headers,
        },
        body: body === undefined ? undefined : binary ? new Uint8Array(body) : JSON.stringify(body),
      });
      for (const line of response.headers.getSetCookie()) {
        const [pair = ''] = line.split(';');
        const [name = '', value = ''] = pair.split('=');
        if (value) cookies.set(name, value);
        else cookies.delete(name);
      }
      const raw = Buffer.from(await response.arrayBuffer());
      const isJson = response.headers.get('content-type')?.includes('json');
      return {
        status: response.status,
        headers: response.headers,
        raw,
        // biome-ignore lint/suspicious/noExplicitAny: les tests vérifient eux-mêmes la forme des réponses.
        body: (isJson && raw.length ? JSON.parse(raw.toString()) : null) as any,
      };
    };
    return {
      cookies,
      request,
      get: (url: string, headers?: Record<string, string>) => request('GET', url, undefined, headers),
      post: (url: string, body?: unknown, headers?: Record<string, string>) => request('POST', url, body, headers),
      patch: (url: string, body?: unknown) => request('PATCH', url, body),
      put: (url: string, body?: unknown, headers?: Record<string, string>) => request('PUT', url, body, headers),
      delete: (url: string) => request('DELETE', url),
      login: (username: string, password: string) => request('POST', '/api/auth/login', { username, password }),
    };
  };

  const admin = async ({ elevated = true } = {}) => {
    const session = client('10.0.0.250');
    await session.login('admin', ADMIN_PASSWORD);
    if (elevated) await session.post('/api/auth/elevate', { password: ADMIN_PASSWORD });
    return session;
  };

  /** Crée un compte prêt à l'emploi (mot de passe initial déjà changé) et le connecte. */
  const user = async (username: string, role: 'user' | 'admin' = 'user') => {
    const created = await context.users.create(
      { username, displayName: '', role, password: USER_PASSWORD },
      { mustChangePassword: false },
    );
    const session = client('10.0.0.20');
    await session.login(username, USER_PASSWORD);
    return { ...session, id: created.id };
  };

  return { origin, dir, context, logs, client, admin, user, advance: (ms: number) => (offset += ms) };
}
