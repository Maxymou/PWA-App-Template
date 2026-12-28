#!/usr/bin/env node
/**
 * Host API : exécute sur le serveur un petit nombre d'opérations de maintenance.
 *
 * - Écoute sur un socket Unix : rien n'est ouvert sur le réseau.
 * - Les commandes sont fixes. Aucune valeur reçue n'est transmise à un shell.
 * - Une seule opération à la fois ; le résultat survit au redémarrage du service.
 *
 * Aucune dépendance : ce fichier s'exécute avec le Node.js du serveur (22 ou plus récent).
 */
import { spawn } from 'node:child_process';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const workdir = path.resolve(process.env.APP_WORKDIR ?? path.join(import.meta.dirname, '..'));
const socketPath = process.env.HOST_API_SOCKET ?? '/run/pwa-host-api/host-api.sock';
const token = process.env.HOST_API_TOKEN ?? '';

const MINUTE = 60_000;
const MAX_OUTPUT = 200_000;
const QUERY_TIMEOUT = 8000;
const operationFile = path.join(workdir, 'runtime/host-operation.json');

const OPERATIONS = {
  check: { command: ['./scripts/update.sh', '--check'], timeout: 2 * MINUTE },
  update: { command: ['./scripts/update.sh'], timeout: 40 * MINUTE },
  backup: { command: ['./scripts/backup.sh'], timeout: 15 * MINUTE },
  restart: { command: ['docker', 'compose', 'restart', '--timeout', '15'], timeout: 3 * MINUTE },
};
const SERVICES = new Set(['frontend', 'backend']);

if (token.length < 32) {
  console.error('HOST_API_TOKEN doit contenir au moins 32 caractères.');
  process.exit(1);
}

const digest = (value) => createHash('sha256').update(value).digest();
const expectedAuthorization = digest(`Bearer ${token}`);
const isAuthorized = (request) => timingSafeEqual(digest(request.headers.authorization ?? ''), expectedAuthorization);

/** Les processus lancés ne reçoivent pas le jeton ni le reste de l'environnement. */
const childEnv = Object.fromEntries(
  ['PATH', 'HOME', 'LANG', 'LC_ALL', 'DOCKER_HOST', 'DOCKER_CONFIG', 'SSH_AUTH_SOCK', 'HTTPS_PROXY', 'NO_PROXY']
    .filter((name) => process.env[name])
    .map((name) => [name, process.env[name]]),
);

/** Valeurs à masquer : relues à chaque fois, .env peut avoir changé. */
function secrets() {
  const values = [token];
  try {
    for (const line of readFileSync(path.join(workdir, '.env'), 'utf8').split('\n')) {
      const match = /^[A-Z0-9_]*(?:PASSWORD|SECRET|TOKEN|KEY)[A-Z0-9_]*=(.+)$/.exec(line.trim());
      const value = match?.[1].replace(/^(["'])(.*)\1$/, '$2');
      if (value && value.length >= 6) values.push(value);
    }
  } catch {
    // Pas de .env lisible : il n'y a que le jeton à masquer.
  }
  return values;
}

function sanitize(text) {
  let clean = text
    // Séquences de couleur des outils en ligne de commande.
    // biome-ignore lint/suspicious/noControlCharactersInRegex: le caractère d'échappement est justement la cible.
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '')
    .replace(/(https?:\/\/)[^/\s@]+@/g, '$1[masqué]@')
    .replace(/(bearer\s+)\S+/gi, '$1[masqué]');
  for (const secret of secrets()) clean = clean.replaceAll(secret, '[masqué]');
  return clean;
}

/** Lance une commande sans shell. Garde la fin de la sortie, tue tout le groupe au délai. */
function run([command, ...args], { timeout, onOutput }) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd: workdir,
      env: childEnv,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    const append = (chunk) => {
      output = (output + chunk).slice(-MAX_OUTPUT);
      onOutput?.(output);
    };
    const killGroup = (signal) => {
      try {
        process.kill(-child.pid, signal);
      } catch {
        // Le groupe est déjà terminé.
      }
    };
    const timer = setTimeout(() => {
      append('\nDélai dépassé : opération interrompue.');
      // Une mise à jour interrompue a besoin de temps pour rétablir la version précédente.
      killGroup('SIGTERM');
      setTimeout(() => killGroup('SIGKILL'), 5 * MINUTE).unref();
    }, timeout);
    child.stdout.setEncoding('utf8').on('data', append);
    child.stderr.setEncoding('utf8').on('data', append);
    child.on('error', (error) => {
      clearTimeout(timer);
      append(error.message);
      resolve({ code: 1, output });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, output });
    });
  });
}

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

let operation = readJson(operationFile);
if (operation?.state === 'running') {
  const output = `${operation.output}\nLe service a été arrêté pendant cette opération.`;
  operation = { ...operation, state: 'failed', finishedAt: new Date().toISOString(), output };
}

function saveOperation() {
  mkdirSync(path.dirname(operationFile), { recursive: true });
  writeFileSync(`${operationFile}.tmp`, JSON.stringify(operation), { mode: 0o600 });
  renameSync(`${operationFile}.tmp`, operationFile);
}

const ownCode = () => digest(readFileSync(import.meta.filename)).toString('hex');
const startedCode = ownCode();

function startOperation(action) {
  const { command, timeout } = OPERATIONS[action];
  operation = {
    id: randomUUID(),
    action,
    state: 'running',
    startedAt: new Date().toISOString(),
    finishedAt: null,
    output: '',
  };
  saveOperation();
  run(command, {
    timeout,
    onOutput: (output) => {
      operation.output = output;
    },
  }).then(({ code, output }) => {
    Object.assign(operation, {
      state: code === 0 ? 'succeeded' : 'failed',
      finishedAt: new Date().toISOString(),
      output: sanitize(output),
    });
    saveOperation();
    console.log(`${action} : ${operation.state} (code ${code})`);
    // La mise à jour a pu remplacer ce fichier : systemd relance le service avec le nouveau code.
    if (ownCode() !== startedCode) server.close(() => process.exit(0));
  });
}

const publicOperation = () => operation && { ...operation, output: sanitize(operation.output) };

async function status() {
  const command = ['docker', 'compose', 'ps', '--all', '--format', 'json'];
  const { code, output } = await run(command, { timeout: QUERY_TIMEOUT });
  if (code !== 0) throw new Error('Docker Compose ne répond pas.');
  const containers = output
    .split('\n')
    .filter((line) => line.startsWith('{'))
    .map((line) => JSON.parse(line))
    .filter((container) => SERVICES.has(container.Service))
    .map(({ Service, State, Health, Status }) => ({ service: Service, state: State, health: Health, status: Status }));
  return { containers, lastUpdate: readJson(path.join(workdir, 'runtime/update-status.json')) };
}

async function logs(params) {
  const service = params.get('service');
  const lines = Number(params.get('lines'));
  if (!SERVICES.has(service) || !Number.isInteger(lines) || lines < 1 || lines > 1000) return null;
  const command = ['docker', 'compose', 'logs', '--no-color', '--no-log-prefix', `--tail=${lines}`, service];
  const { output } = await run(command, { timeout: QUERY_TIMEOUT });
  return { output: sanitize(output) };
}

async function route(request) {
  const { pathname, searchParams } = new URL(request.url, 'http://host-api');
  if (request.method === 'GET') {
    if (pathname === '/status') return [200, await status()];
    if (pathname === '/operation') return [200, { operation: publicOperation() }];
    if (pathname === '/logs') {
      const result = await logs(searchParams);
      return result ? [200, result] : [400, { error: 'Paramètres invalides.' }];
    }
  }
  const action = pathname.slice(1);
  if (request.method === 'POST' && Object.hasOwn(OPERATIONS, action)) {
    if (operation?.state === 'running') return [409, { error: 'Une opération est déjà en cours.' }];
    startOperation(action);
    return [202, { operation: publicOperation() }];
  }
  return [404, { error: 'Route inconnue.' }];
}

const server = createServer(async (request, response) => {
  // Aucune route ne lit de corps : ce qui est envoyé est ignoré.
  request.resume();
  let code = 401;
  let body = { error: 'Accès refusé.' };
  if (isAuthorized(request)) {
    try {
      [code, body] = await route(request);
    } catch (error) {
      console.error(error);
      [code, body] = [500, { error: 'La Host API a rencontré une erreur. Voir journalctl sur le serveur.' }];
    }
  }
  response.writeHead(code, { 'content-type': 'application/json; charset=utf-8', connection: 'close' });
  response.end(JSON.stringify(body));
});
server.requestTimeout = 10_000;
server.maxConnections = 20;

// Un socket resté d'un arrêt brutal empêcherait le démarrage. Tout autre fichier est laissé en place.
if (existsSync(socketPath) && lstatSync(socketPath).isSocket()) rmSync(socketPath);
process.umask(0o117);
server.listen(socketPath, () => {
  process.umask(0o077);
  console.log(`Host API prête sur ${socketPath} pour ${workdir}`);
});
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
