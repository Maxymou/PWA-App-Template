import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { bootstrap } from '../src/bootstrap.ts';
import { appIdentity } from '../src/config/app-identity.ts';
import { loadConfig } from '../src/config/env.ts';
import { openDatabase } from '../src/db/database.ts';
import { createLogger } from '../src/lib/logger.ts';
import { checkPassword } from '../src/lib/password-policy.ts';
import { ADMIN_PASSWORD, createDataDir, startApp } from './helpers.ts';

const silent = createLogger('silent');

describe('configuration', () => {
  const production = (env: NodeJS.ProcessEnv) => {
    const dir = createDataDir();
    return bootstrap(loadConfig({ NODE_ENV: 'production', DATA_DIR: dir, RUNTIME_PATH: dir, ...env }), silent);
  };

  test('refuse de créer un administrateur faible ou absent en production', async () => {
    await expect(production({})).rejects.toThrow('ADMIN_PASSWORD');
    await expect(production({ ADMIN_PASSWORD: '' })).rejects.toThrow('ADMIN_PASSWORD');
    await expect(production({ ADMIN_PASSWORD: 'admin' })).rejects.toThrow('ADMIN_PASSWORD');
    await expect(production({ ADMIN_PASSWORD: 'change-me-please-now' })).rejects.toThrow('ADMIN_PASSWORD');
    const context = await production({ ADMIN_PASSWORD });
    expect(context.users.list()).toMatchObject([{ username: 'admin', mustChangePassword: true }]);
    context.db.close();
  });

  test('signale toutes les variables invalides', () => {
    expect(() => loadConfig({ PORT: 'abc', PUBLIC_URL: 'ftp://x' })).toThrow(/PORT[\s\S]*PUBLIC_URL/);
    expect(() => loadConfig({ HOST_API_ENABLED: 'true', HOST_API_TOKEN: 'court' })).toThrow('HOST_API_TOKEN');
    expect(() => loadConfig({ PUBLIC_URL: 'https://a.example', COOKIE_SECURE: 'false' })).toThrow('COOKIE_SECURE');
    expect(loadConfig({}).environment).toBe('production');
    expect(loadConfig({ PUBLIC_URL: 'https://a.example' }).session.cookieSecure).toBe('true');
  });

  test('la politique de mots de passe accepte les phrases et refuse les motifs courants', () => {
    expect(checkPassword('le chat dort sur le toit')).toBeNull();
    for (const weak of ['court', 'aaaaaaaaaaaaaa', 'Password123!!', 'motdepasse2026', 'azertyazerty']) {
      expect(checkPassword(weak), weak).not.toBeNull();
    }
  });
});

describe('base de données', () => {
  test('annule entièrement une transaction en échec', () => {
    const db = openDatabase(':memory:');
    db.exec('CREATE TABLE t (v INTEGER) STRICT');
    expect(() =>
      db.transaction(() => {
        db.run('INSERT INTO t VALUES (1)');
        throw new Error('stop');
      }),
    ).toThrow('stop');
    expect(db.all('SELECT * FROM t')).toEqual([]);
    db.transaction(() => db.run('INSERT INTO t VALUES (2)'));
    expect(db.all('SELECT * FROM t')).toHaveLength(1);
    db.close();
  });

  test('refuse une base créée par un socle plus récent', async () => {
    const dir = createDataDir();
    const config = loadConfig({ NODE_ENV: 'test', DATA_DIR: dir, RUNTIME_PATH: dir, ADMIN_PASSWORD });
    const first = await bootstrap(config, silent);
    first.db.run("INSERT INTO schema_migrations VALUES ('core/999-futur', 1)");
    first.db.close();
    await expect(bootstrap(config, silent)).rejects.toThrow('version plus récente');
  });

  test('le fichier est privé et les données survivent au redémarrage', async () => {
    const dir = createDataDir();
    const first = await startApp({ dir });
    const user = await first.user('lea');
    await user.post('/api/notes', { title: 'Persistante' });
    expect(fs.statSync(first.context.config.paths.database).mode & 0o777).toBe(0o600);
    const second = await startApp({ dir, env: { ADMIN_PASSWORD: '' } });
    expect((await second.user('max').then((max) => max.get('/api/notes'))).body.notes).toEqual([]);
    expect(second.context.db.all('SELECT title FROM notes')).toEqual([{ title: 'Persistante' }]);
  });

  test('les outils en ligne de commande sauvegardent et réinitialisent', async () => {
    const app = await startApp();
    await app.user('lea');
    const env = {
      ...process.env,
      NODE_ENV: 'test',
      DATA_DIR: path.join(app.dir, 'data'),
      RUNTIME_PATH: path.join(app.dir, 'runtime'),
    };
    const cli = (...args: string[]) =>
      execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'src/cli.ts', ...args], {
        cwd: path.join(import.meta.dirname, '..'),
        env,
        encoding: 'utf8',
      });
    const target = path.join(app.dir, 'copie', 'app.db');
    cli('snapshot', target);
    const copy = openDatabase(target);
    expect(copy.all('SELECT username FROM users ORDER BY username')).toEqual([
      { username: 'admin' },
      { username: 'lea' },
    ]);
    copy.close();
    expect(cli('schema')).toContain('core/001-initial');
    const password = cli('reset-password', 'lea').trim().split(' : ')[1] ?? '';
    expect((await app.client().login('lea', password)).body.user.mustChangePassword).toBe(true);
  });
});

describe('reprise des données V1', () => {
  const v1Hash = (password: string) => {
    const salt = crypto.randomBytes(16).toString('hex');
    return `scrypt$${salt}$${crypto.scryptSync(password, salt, 64).toString('hex')}`;
  };
  const prepare = async (users: unknown) => {
    const dir = createDataDir();
    const uploads = path.join(dir, 'runtime', 'uploads');
    fs.mkdirSync(path.join(dir, 'data'));
    fs.mkdirSync(uploads, { recursive: true });
    fs.writeFileSync(path.join(dir, 'data', 'users.json'), JSON.stringify({ users, sessions: [] }));
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#123456' } })
      .png()
      .toFile(path.join(uploads, 'logo-v1.png'));
    fs.writeFileSync(path.join(uploads, 'icon-v1.svg'), '<svg/>');
    fs.writeFileSync(
      path.join(dir, 'runtime', 'app-config.json'),
      JSON.stringify({
        appName: 'Papoto',
        shortName: appIdentity.shortName,
        primaryColor: '#2563eb',
        supportEmail: 'aide@papoto.example',
        logoUrl: '/uploads/logo-v1.png',
        pwaIconUrl: '/uploads/icon-v1.svg',
      }),
    );
    return dir;
  };
  const account = (username: string, password: string, extra = {}) => ({
    id: crypto.randomUUID(),
    username,
    displayName: username,
    role: 'admin',
    active: true,
    passwordHash: v1Hash(password),
    createdAt: '2026-01-02T03:04:05.000Z',
    lastLoginAt: null,
    ...extra,
  });

  test('conserve comptes, mots de passe, personnalisation et fichiers sources', async () => {
    const dir = await prepare([account('marie', 'ancien-mdp'), account('root', 'admin')]);
    const source = fs.readFileSync(path.join(dir, 'data', 'users.json'), 'utf8');
    const app = await startApp({ dir, env: { ADMIN_PASSWORD: '' } });

    const marie = app.client();
    expect((await marie.login('marie', 'ancien-mdp')).body.user).toMatchObject({
      createdAt: '2026-01-02T03:04:05.000Z',
      mustChangePassword: false,
    });
    expect(app.context.users.findByUsername('marie')?.password_hash).toMatch(/^scrypt\$32768\$/);
    expect((await app.client().login('marie', 'ancien-mdp')).status).toBe(200);
    // Un mot de passe par défaut de la V1 doit être changé.
    expect((await app.client().login('root', 'admin')).body.user.mustChangePassword).toBe(true);

    const { customization } = (await marie.get('/api/app-customization')).body;
    expect(customization).toMatchObject({
      name: 'Papoto',
      primaryColor: '#0f766e',
      supportEmail: 'aide@papoto.example',
    });
    expect((await marie.get(customization.logoUrl)).status).toBe(200);
    expect(customization.icons).toBeNull();
    expect(app.logs.join('')).toContain('Image V1 non reprise');
    expect(fs.readFileSync(path.join(dir, 'data', 'users.json'), 'utf8')).toBe(source);
  });

  test("n'est exécutée qu'une fois", async () => {
    const dir = await prepare([account('marie', 'ancien-mdp')]);
    const first = await startApp({ dir });
    await first.context.customization.reset();
    const second = await startApp({ dir });
    expect(second.context.customization.get().name).toBe(appIdentity.name);
  });

  test('un fichier utilisateurs endommagé bloque le démarrage', async () => {
    const dir = await prepare([account('marie', 'x', { passwordHash: 'inconnu' })]);
    await expect(startApp({ dir })).rejects.toThrow('Import V1');
    fs.writeFileSync(path.join(dir, 'data', 'users.json'), '{tronqué');
    await expect(startApp({ dir })).rejects.toThrow('illisible');
  });
});
