import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';

export const projectRoot = path.join(import.meta.dirname, '..');
const fakeBin = path.join(import.meta.dirname, 'fixtures/bin');

export function tempDir(t) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pwa-tools-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export const fakeEnv = (state) => ({
  ...process.env,
  PATH: `${fakeBin}:${process.env.PATH}`,
  FAKE_DOCKER_STATE: state,
  STABILITY_DELAY: '0.1',
});

/** Lance une commande et renvoie toujours son code et ses sorties. */
export function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], ...options });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.stdin.end(options.input ?? '');
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

const git = (cwd, ...args) =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'tag.gpgsign=false',
      ...args,
    ],
    { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
  ).trim();

/**
 * Un vrai dépôt distant, un serveur installé qui le suit, et Docker simulé.
 * L'application en service répond sur un vrai port HTTP.
 */
export async function installedServer(t) {
  const dir = tempDir(t);
  const origin = path.join(dir, 'origin');
  const server = path.join(dir, 'server');
  const state = path.join(dir, 'docker');
  mkdirSync(origin);
  mkdirSync(state);

  let healthy = true;
  const http = createServer((_request, response) => {
    response.statusCode = healthy ? 200 : 503;
    response.end();
  });
  await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve));
  t.after(() => http.close());

  git(origin, 'init', '--quiet', '--initial-branch=main');
  cpSync(path.join(projectRoot, 'scripts'), path.join(origin, 'scripts'), { recursive: true });
  writeFileSync(path.join(origin, '.gitignore'), '.env\n/runtime/\n/backups/\n');
  writeFileSync(path.join(origin, 'SCHEMA'), '1');
  git(origin, 'add', '-A');
  git(origin, 'commit', '--quiet', '-m', 'Version initiale');
  git(dir, 'clone', '--quiet', origin, server);

  const initial = git(server, 'rev-parse', 'HEAD');
  writeFileSync(
    path.join(server, '.env'),
    `DOCKER_PROJECT_NAME=demo\nAPP_PORT=${http.address().port}\nAPP_BIND=127.0.0.1\n`,
  );
  writeFileSync(
    path.join(state, 'images'),
    JSON.stringify({ 'demo-frontend:local': initial, 'demo-backend:local': initial }),
  );
  writeFileSync(path.join(state, 'running'), initial);
  writeFileSync(path.join(state, 'schema'), '1');
  writeFileSync(path.join(state, 'db'), 'données précieuses');

  return {
    server,
    initial,
    state,
    setHealthy: (value) => {
      healthy = value;
    },
    publish(files, message = 'Nouvelle version') {
      for (const [name, content] of Object.entries(files)) writeFileSync(path.join(origin, name), content);
      git(origin, 'add', '-A');
      git(origin, 'commit', '--quiet', '-m', message);
      return git(origin, 'rev-parse', 'HEAD');
    },
    tag: (name) => git(origin, 'tag', name),
    git: (...args) => git(server, ...args),
    script: (name, args = [], env = {}) =>
      run(path.join(server, 'scripts', name), args, { cwd: server, env: { ...fakeEnv(state), ...env } }),
    docker: (name) => readFileSync(path.join(state, name), 'utf8'),
    setDocker: (name, value) => writeFileSync(path.join(state, name), value),
    status: () => {
      const file = path.join(server, 'runtime/update-status.json');
      return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    },
    backups: () => {
      const backups = path.join(server, 'backups');
      return existsSync(backups) ? readdirSync(backups).sort() : [];
    },
    setEnv: (line) =>
      writeFileSync(path.join(server, '.env'), `${readFileSync(path.join(server, '.env'), 'utf8')}${line}\n`),
  };
}
