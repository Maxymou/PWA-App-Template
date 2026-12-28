#!/usr/bin/env node
// Démarre une instance jetable pour Playwright : backend sur une base vide et build de production.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const dir = mkdtempSync(path.join(os.tmpdir(), 'pwa-e2e-'));
const run = (command, args, env = {}) =>
  spawn(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit' });

const children = [
  run('node', ['--disable-warning=ExperimentalWarning', 'backend/src/server.ts'], {
    NODE_ENV: 'production',
    PORT: '3100',
    LOG_LEVEL: 'warn',
    DATA_DIR: path.join(dir, 'data'),
    RUNTIME_PATH: path.join(dir, 'runtime'),
    ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD ?? 'e2e-initiale-phrase-42',
  }),
  run('node', ['node_modules/vite/bin/vite.js', 'preview', 'frontend', '--port', '4173', '--strictPort'], {
    BACKEND_URL: 'http://127.0.0.1:3100',
  }),
];
const stop = () => {
  for (const child of children) child.kill('SIGTERM');
  rmSync(dir, { recursive: true, force: true });
  process.exit();
};
for (const child of children) child.on('exit', stop);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
