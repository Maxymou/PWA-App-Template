import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fakeEnv, projectRoot, run } from './helpers.mjs';

const TOKEN = 'jeton-de-test-0123456789abcdef0123456789';
const PASSWORD = 'mot-de-passe-initial';
const script = path.join(projectRoot, 'host-tools/host-api.mjs');
let dir;
let socketPath;
let child;

const start = async () => {
  const { PATH } = fakeEnv('');
  // Le Docker simulé retrouve son état par HOME : la Host API ne transmet pas les autres variables.
  child = spawn('node', [script], {
    env: { PATH, HOME: dir, APP_WORKDIR: dir, HOST_API_SOCKET: socketPath, HOST_API_TOKEN: TOKEN, AUTRE_SECRET: 'x' },
  });
  await new Promise((resolve, reject) => {
    child.stdout.once('data', resolve);
    child.once('exit', reject);
  });
};
const stop = async (signal) => {
  const exited = new Promise((resolve) => child.once('exit', resolve));
  child.kill(signal);
  await exited;
};

const call = (method, url, authorization = `Bearer ${TOKEN}`) =>
  new Promise((resolve, reject) => {
    const req = request({ socketPath, method, path: url, headers: { authorization } }, async (response) => {
      let body = '';
      for await (const chunk of response) body += chunk;
      resolve({ status: response.statusCode, body: JSON.parse(body) });
    });
    req.on('error', reject);
    req.end();
  });
const settled = async () => {
  for (;;) {
    const { operation } = (await call('GET', '/operation')).body;
    if (operation.state !== 'running') return operation;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
};
const fakeScript = (name, content) => {
  const file = path.join(dir, 'scripts', name);
  writeFileSync(file, `#!/bin/sh\n${content}\n`);
  chmodSync(file, 0o755);
};

before(async () => {
  dir = mkdtempSync(path.join(os.tmpdir(), 'pwa-host-'));
  socketPath = path.join(dir, 'api.sock');
  mkdirSync(path.join(dir, 'scripts'));
  mkdirSync(path.join(dir, 'runtime'));
  writeFileSync(path.join(dir, '.env'), `ADMIN_PASSWORD=${PASSWORD}\n`);
  writeFileSync(path.join(dir, 'leak'), PASSWORD);
  writeFileSync(path.join(dir, 'running'), 'abc');
  await start();
});
after(async () => {
  await stop('SIGTERM');
  rmSync(dir, { recursive: true, force: true });
});

test('refuse de démarrer avec un jeton trop court', async () => {
  const result = await run('node', [script], { env: { ...process.env, HOST_API_TOKEN: 'court' } });
  assert.equal(result.code, 1);
});

test('le socket n’est accessible qu’au compte et au groupe du service', () => {
  const stat = statSync(socketPath);
  assert.ok(stat.isSocket());
  assert.equal(stat.mode & 0o777, 0o660);
});

test('exige le jeton sur toutes les routes', async () => {
  for (const authorization of ['', 'Bearer faux', TOKEN]) {
    assert.equal((await call('GET', '/status', authorization)).status, 401);
    assert.equal((await call('POST', '/update', authorization)).status, 401);
  }
});

test('n’expose que les services et les champs prévus', async () => {
  const { status, body } = await call('GET', '/status');
  assert.equal(status, 200);
  assert.deepEqual(body.containers, [
    { service: 'frontend', state: 'running', health: 'healthy', status: 'Up' },
    { service: 'backend', state: 'running', health: 'healthy', status: 'Up' },
  ]);
  assert.equal(body.lastUpdate, null);
});

test('masque les secrets des journaux et refuse les paramètres inattendus', async () => {
  const { body } = await call('GET', '/logs?service=backend&lines=10');
  assert.match(body.output, /\[masqué\]/);
  assert.ok(!body.output.includes(PASSWORD));
  for (const query of ['service=permissions&lines=10', 'service=backend&lines=99999', 'service=--help&lines=10', '']) {
    assert.equal((await call('GET', `/logs?${query}`)).status, 400, query);
  }
});

test('n’exécute que les actions prévues', async () => {
  for (const [method, url] of [
    ['POST', '/exec'],
    ['POST', '/constructor'],
    ['POST', '/'],
    ['GET', '/update'],
    ['POST', '/logs'],
  ]) {
    assert.equal((await call(method, url)).status, 404, `${method} ${url}`);
  }
});

test('une seule opération à la fois, sans secret dans l’environnement ni la sortie', async () => {
  fakeScript('update.sh', `env; echo "$0 $*"; echo ${PASSWORD}; sleep 0.5`);
  assert.equal((await call('POST', '/check')).status, 202);
  for (const action of ['check', 'update', 'restart', 'backup']) {
    assert.equal((await call('POST', `/${action}`)).status, 409);
  }
  const operation = await settled();
  assert.equal(operation.state, 'succeeded');
  assert.match(operation.output, /update\.sh --check/);
  assert.ok(!operation.output.includes('HOST_API_TOKEN'));
  assert.ok(!operation.output.includes('AUTRE_SECRET'));
  assert.ok(!operation.output.includes(PASSWORD));
});

test('signale l’échec d’une opération', async () => {
  fakeScript('backup.sh', 'echo "disque plein" >&2; exit 1');
  await call('POST', '/backup');
  const operation = await settled();
  assert.equal(operation.state, 'failed');
  assert.match(operation.output, /disque plein/);
});

test('retrouve la dernière opération après un arrêt brutal', async () => {
  fakeScript('backup.sh', 'sleep 1');
  await call('POST', '/backup');
  await stop('SIGKILL');
  await start();
  const { operation } = (await call('GET', '/operation')).body;
  assert.equal(operation.state, 'failed');
  assert.match(operation.output, /arrêté pendant cette opération/);
  assert.equal(JSON.parse(readFileSync(path.join(dir, 'runtime/host-operation.json'), 'utf8')).action, 'backup');
});
