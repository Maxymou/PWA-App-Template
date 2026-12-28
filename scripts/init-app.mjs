#!/usr/bin/env node
/**
 * Transforme une copie du template en nouvelle application : identité, icônes et,
 * au choix, configuration du serveur. À lancer une seule fois, avant le premier commit.
 *
 *   npm run init
 *   npm run init -- --yes --id papoto --name Papoto [--short-name …] [--description …] [--color #rrggbb]
 *
 * scripts/update.sh n'appelle jamais ce script.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';

const TEMPLATE_ID = 'pwa-app-template';
const root = path.join(import.meta.dirname, '..');
const read = (file) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const write = (file, value) => writeFileSync(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`);

const { values: options } = parseArgs({
  options: {
    yes: { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
    id: { type: 'string' },
    name: { type: 'string' },
    'short-name': { type: 'string' },
    description: { type: 'string' },
    color: { type: 'string' },
  },
});

const fail = (message) => {
  console.error(`Erreur : ${message}`);
  process.exit(1);
};
const slugify = (value) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

const config = read('app.config.json');
if (config.id !== TEMPLATE_ID && !options.force) {
  fail(
    `cette application est déjà initialisée (« ${config.id} »). Modifiez app.config.json, ou relancez avec --force.`,
  );
}

const terminal = options.yes ? null : createInterface({ input: process.stdin, output: process.stdout });
const checks = {
  name: (value) => (value.length >= 1 && value.length <= 80 ? null : 'de 1 à 80 caractères'),
  id: (value) => (/^[a-z0-9][a-z0-9-]{1,39}$/.test(value) ? null : 'minuscules, chiffres et tirets, 2 à 40 caractères'),
  shortName: (value) => (value.length >= 1 && value.length <= 24 ? null : 'de 1 à 24 caractères'),
  description: (value) => (value.length <= 300 ? null : '300 caractères maximum'),
  color: (value) => (/^#[0-9a-f]{6}$/i.test(value) ? null : 'format #rrggbb'),
};
async function ask(key, question, given, fallback) {
  for (;;) {
    const answer = terminal ? (await terminal.question(`${question} [${given ?? fallback}] : `)).trim() : '';
    const value = answer || (given ?? fallback);
    const problem = checks[key](value);
    if (!problem) return value;
    if (!terminal) fail(`${question} : ${problem}.`);
    console.log(`  Valeur refusée : ${problem}.`);
  }
}

const name = await ask('name', "Nom de l'application", options.name, 'Mon application');
const id = await ask('id', 'Identifiant technique', options.id, slugify(name));
const shortName = await ask('shortName', "Nom court, sous l'icône", options['short-name'], name.slice(0, 12).trim());
const description = await ask('description', 'Description', options.description, `Application ${name}.`);
const primaryColor = await ask('color', 'Couleur principale', options.color, config.primaryColor);
const configureServer = terminal
  ? (await terminal.question('Créer aussi le fichier .env sur cette machine ? (o/N) : ')).trim()
  : '';
terminal?.close();

write('app.config.json', { ...config, id, name, shortName, description, primaryColor });
write('package.json', { ...read('package.json'), name: id });
const lock = read('package-lock.json');
lock.name = id;
lock.packages[''].name = id;
write('package-lock.json', lock);

// Valeurs utilisées quand .env n'est pas renseigné : deux applications ne doivent pas se gêner.
for (const file of ['docker-compose.yml', '.env.example', 'scripts/lib.sh']) {
  const content = readFileSync(path.join(root, file), 'utf8');
  writeFileSync(path.join(root, file), content.replaceAll(TEMPLATE_ID, id));
}

execFileSync(process.execPath, [path.join(root, 'scripts/generate-icons.mjs')], { stdio: 'inherit' });
if (/^o(ui)?$/i.test(configureServer)) {
  if (existsSync(path.join(root, '.env'))) console.log('.env existe déjà : conservé tel quel.');
  else execFileSync(path.join(root, 'scripts/setup-env.sh'), { stdio: 'inherit' });
}

console.log(`
${name} est prête. Étapes suivantes :
  1. Relire et committer : git add -A && git commit -m "Initialise ${name}"
  2. Développer          : npm run dev
  3. Sur le serveur      : ./scripts/setup-env.sh, puis docker compose up -d --build --wait`);
