#!/usr/bin/env node
// Lance backend et frontend avec rechargement automatique. Données dans .data/, jamais versionnées.
import { spawn } from 'node:child_process';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const env = {
  NODE_ENV: 'development',
  DATA_DIR: path.join(root, '.data'),
  RUNTIME_PATH: path.join(root, '.data/runtime'),
  ADMIN_PASSWORD: 'admin-dev',
  ...process.env,
};

const children = ['backend', 'frontend'].map((name) =>
  spawn('npm', ['run', 'dev', '--silent', '-w', name], { cwd: root, env, stdio: 'inherit' }),
);
const stop = () => {
  for (const child of children) child.kill('SIGTERM');
};
for (const child of children) {
  child.on('exit', (code) => {
    process.exitCode ||= code ?? 0;
    stop();
  });
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
console.log('Application : http://localhost:5173  (compte de développement : admin / admin-dev)');
