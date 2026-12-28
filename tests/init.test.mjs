import assert from 'node:assert/strict';
import { cpSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { projectRoot, run, tempDir } from './helpers.mjs';

const COPIED = [
  'app.config.json',
  'package.json',
  'package-lock.json',
  'docker-compose.yml',
  '.env.example',
  'scripts',
];

const IDENTIFIED = [...COPIED.filter((name) => name !== 'scripts'), 'scripts/lib.sh'];

function templateCopy(t) {
  const dir = tempDir(t);
  for (const name of COPIED) cpSync(path.join(projectRoot, name), path.join(dir, name), { recursive: true });
  // Dans une application déjà initialisée, on repart de l'état du template.
  const { id } = JSON.parse(readFileSync(path.join(dir, 'app.config.json'), 'utf8'));
  for (const name of IDENTIFIED) {
    const file = path.join(dir, name);
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll(id, 'pwa-app-template'));
  }
  symlinkSync(path.join(projectRoot, 'node_modules'), path.join(dir, 'node_modules'));
  const read = (name) => readFileSync(path.join(dir, name), 'utf8');
  const init = (...args) => run('node', ['scripts/init-app.mjs', ...args], { cwd: dir });
  return { dir, read, init };
}

describe('initialisation', { concurrency: 4 }, () => {
  test('init-app applique la nouvelle identité partout', async (t) => {
    const { dir, read, init } = templateCopy(t);
    const result = await init('--yes', '--name', 'Élan Vital', '--color', '#aa3355');
    assert.equal(result.code, 0, result.stderr);
    const config = JSON.parse(read('app.config.json'));
    assert.equal(config.id, 'elan-vital');
    assert.equal(config.primaryColor, '#aa3355');
    for (const name of ['package.json', 'package-lock.json', 'docker-compose.yml', '.env.example', 'scripts/lib.sh']) {
      assert.doesNotMatch(read(name), /pwa-app-template/, name);
    }
    assert.ok(statSync(path.join(dir, 'frontend/public/icons/icon-maskable-512.png')).size > 500);
    assert.ok(statSync(path.join(dir, 'scripts/lib.sh')).mode & 0o400);
  });

  test('init-app refuse une application déjà initialisée', async (t) => {
    const { read, init } = templateCopy(t);
    assert.equal((await init('--yes', '--name', 'Première')).code, 0);
    const before = read('app.config.json');
    const result = await init('--yes', '--name', 'Seconde');
    assert.equal(result.code, 1);
    assert.equal(read('app.config.json'), before);
  });

  test('init-app refuse des valeurs invalides sans rien modifier', async (t) => {
    const { read, init } = templateCopy(t);
    const before = read('app.config.json');
    for (const args of [
      ['--color', 'rouge'],
      ['--id', '../x'],
      ['--name', 'x'.repeat(81)],
    ]) {
      assert.equal((await init('--yes', ...args)).code, 1, args.join(' '));
    }
    assert.equal(read('app.config.json'), before);
  });

  test('setup-env génère un secret unique, des droits stricts, et ne remplace rien', async (t) => {
    const passwords = [];
    for (const copy of [templateCopy(t), templateCopy(t)]) {
      const args = [
        '--yes',
        '--port',
        '3210',
        '--public-url',
        'https://app.example.org',
        '--trusted-proxy',
        '10.0.0.2',
      ];
      const script = path.join(copy.dir, 'scripts/setup-env.sh');
      assert.equal((await run(script, args)).code, 0);
      const env = copy.read('.env');
      assert.equal(statSync(path.join(copy.dir, '.env')).mode & 0o777, 0o600);
      assert.match(env, /^APP_PORT=3210$/m);
      assert.match(env, /^PUBLIC_URL=https:\/\/app\.example\.org$/m);
      assert.match(env, /^SESSION_COOKIE_NAME=pwa_app_template_session$/m);
      passwords.push(/^ADMIN_PASSWORD=(.{24})$/m.exec(env)[1]);

      assert.equal((await run(script, args)).code, 1);
      assert.equal(copy.read('.env'), env);
    }
    assert.notEqual(passwords[0], passwords[1]);
  });

  test('setup-env refuse les valeurs invalides', async (t) => {
    const { dir } = templateCopy(t);
    for (const args of [
      ['--port', '70000'],
      ['--public-url', 'javascript:x'],
      ['--admin', 'a|b'],
      ['--project', 'A B'],
    ]) {
      assert.equal((await run(path.join(dir, 'scripts/setup-env.sh'), ['--yes', ...args])).code, 1, args.join(' '));
    }
  });
});
