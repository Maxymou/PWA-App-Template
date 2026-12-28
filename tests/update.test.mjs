import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { installedServer } from './helpers.mjs';

describe('update.sh', { concurrency: 4 }, () => {
  test('installe la nouvelle version après une sauvegarde et la vérifie', async (t) => {
    const app = await installedServer(t);
    const target = app.publish({ 'nouveau.txt': 'v2' });
    const env = readFileSync(path.join(app.server, '.env'), 'utf8');

    const result = await app.script('update.sh');

    assert.equal(result.code, 0, result.stderr);
    assert.equal(app.git('rev-parse', 'HEAD'), target);
    assert.equal(app.git('branch', '--show-current'), 'main');
    assert.equal(app.docker('running'), target);
    assert.equal(app.docker('db'), 'données précieuses');
    assert.equal(app.backups().length, 1);
    assert.equal(readFileSync(path.join(app.server, '.env'), 'utf8'), env);
    const { state, from, to } = app.status();
    assert.deepEqual({ state, from, to }, { state: 'success', from: app.initial, to: target });
  });

  test('ne fait rien quand la version est déjà installée', async (t) => {
    const app = await installedServer(t);
    const result = await app.script('update.sh', ['normal']);
    assert.equal(result.code, 0);
    assert.equal(app.status(), null);
    assert.doesNotMatch(app.docker('calls'), /compose (build|up)/);
  });

  test('--check annonce les changements sans rien modifier', async (t) => {
    const app = await installedServer(t);
    app.publish({ a: '1' }, 'Ajoute la page A');
    const result = await app.script('update.sh', ['--check']);
    assert.equal(result.code, 0);
    assert.match(result.stdout, /Mise à jour disponible[\s\S]*Ajoute la page A/);
    assert.equal(app.git('rev-parse', 'HEAD'), app.initial);
    assert.equal(app.status(), null);
    assert.deepEqual(app.backups(), []);
  });

  test('refuse d’écraser une personnalisation locale', async (t) => {
    const app = await installedServer(t);
    app.publish({ SCHEMA: '2' });
    writeFileSync(path.join(app.server, 'SCHEMA'), 'personnalisé');
    const result = await app.script('update.sh');
    assert.equal(result.code, 1);
    assert.match(result.stderr, /fichiers versionnés ont été modifiés/);
    assert.equal(readFileSync(path.join(app.server, 'SCHEMA'), 'utf8'), 'personnalisé');
    assert.equal(app.docker('running'), app.initial);
  });

  test('refuse un historique divergent et conserve les commits locaux', async (t) => {
    const app = await installedServer(t);
    app.publish({ a: '1' });
    writeFileSync(path.join(app.server, 'local.txt'), 'à moi');
    app.git('add', 'local.txt');
    app.git('commit', '-m', 'Commit local');
    const local = app.git('rev-parse', 'HEAD');
    const result = await app.script('update.sh');
    assert.equal(result.code, 1);
    assert.equal(app.git('rev-parse', 'HEAD'), local);
    assert.equal(app.docker('running'), app.initial);
  });

  test('laisse l’ancienne version en service quand la construction échoue', async (t) => {
    const app = await installedServer(t);
    app.publish({ BROKEN_BUILD: '' });
    const result = await app.script('update.sh');
    assert.equal(result.code, 1);
    assert.equal(app.git('rev-parse', 'HEAD'), app.initial);
    assert.equal(app.docker('running'), app.initial);
    assert.doesNotMatch(app.docker('calls'), /compose up/);
    assert.equal(app.status().state, 'failed');
  });

  test('revient en arrière quand la nouvelle version ne démarre pas', async (t) => {
    const app = await installedServer(t);
    app.publish({ BROKEN_START: '' });
    const result = await app.script('update.sh');
    assert.equal(result.code, 3, result.stderr);
    assert.equal(app.git('rev-parse', 'HEAD'), app.initial);
    assert.equal(app.docker('running'), app.initial);
    assert.equal(app.docker('db'), 'données précieuses');
    assert.equal(app.status().state, 'rolled-back');
  });

  test('revient en arrière quand la nouvelle version plante en boucle', async (t) => {
    const app = await installedServer(t);
    app.publish({ CRASH_LOOP: '' });
    assert.equal((await app.script('update.sh')).code, 3);
    assert.equal(app.docker('running'), app.initial);
  });

  test('restaure aussi la base si sa structure a changé avant l’échec', async (t) => {
    const app = await installedServer(t);
    app.publish({ BROKEN_START: '', SCHEMA: '2' });
    const result = await app.script('update.sh');
    assert.equal(result.code, 3, result.stderr);
    assert.equal(app.docker('schema'), '1');
    assert.match(app.docker('calls'), /cli\.ts verify/);
  });

  test('signale un retour arrière impossible au lieu d’annoncer un succès', async (t) => {
    const app = await installedServer(t);
    app.publish({ a: '1' });
    app.setHealthy(false);
    const result = await app.script('update.sh');
    assert.equal(result.code, 2);
    assert.equal(app.status().state, 'failed');
  });

  test('--rollback rétablit la version précédente à la demande', async (t) => {
    const app = await installedServer(t);
    app.publish({ SCHEMA: '2' });
    assert.equal((await app.script('update.sh')).code, 0);
    const result = await app.script('update.sh', ['--rollback']);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(app.docker('running'), app.initial);
    assert.equal(app.docker('schema'), '1');
    assert.equal(app.git('rev-parse', 'HEAD'), app.initial);
    assert.equal((await app.script('update.sh', ['--rollback'])).code, 1, 'un seul retour possible');
  });

  test('installe une version précise, puis suit le canal « release »', async (t) => {
    const app = await installedServer(t);
    const first = app.publish({ a: '1' });
    app.tag('v2.0.9');
    const second = app.publish({ a: '2' });
    app.tag('v2.0.10');
    app.publish({ a: '3' });

    assert.equal((await app.script('update.sh', ['--ref', 'v2.0.9'])).code, 0);
    assert.equal(app.docker('running'), first);
    app.setEnv('UPDATE_CHANNEL=release');
    assert.equal((await app.script('update.sh')).code, 0);
    assert.equal(app.docker('running'), second);
  });

  test('refuse une version non signée quand la signature est exigée', async (t) => {
    const app = await installedServer(t);
    app.publish({ a: '1' });
    app.setEnv('UPDATE_REQUIRE_SIGNATURE=true');
    const result = await app.script('update.sh');
    assert.equal(result.code, 1);
    assert.match(result.stderr, /Signature/);
    assert.equal(app.docker('running'), app.initial);
  });

  test('refuse les options inconnues et les références malveillantes', async (t) => {
    const app = await installedServer(t);
    for (const args of [['--force'], ['--ref'], ['--ref', '--upload-pack=touch /tmp/x']]) {
      assert.equal((await app.script('update.sh', args)).code, 64, args.join(' '));
    }
  });

  test('refuse un second lancement sans toucher au suivi du premier', async (t) => {
    const app = await installedServer(t);
    app.publish({ a: '1' });
    assert.equal((await app.script('update.sh')).code, 0);
    const before = app.status();
    app.publish({ a: '2' });

    const lock = path.join(app.server, 'runtime/operation.lock');
    const holder = spawn('flock', [lock, '-c', 'echo prêt; exec sleep 30'], { detached: true });
    t.after(() => process.kill(-holder.pid));
    await new Promise((resolve) => holder.stdout.once('data', resolve));

    assert.equal((await app.script('update.sh')).code, 75);
    assert.deepEqual(app.status(), before);
  });

  test('s’arrête avant tout changement si Docker est inaccessible', async (t) => {
    const app = await installedServer(t);
    app.publish({ a: '1' });
    app.setDocker('down', '1');
    assert.equal((await app.script('update.sh')).code, 1);
    assert.equal(app.git('rev-parse', 'HEAD'), app.initial);
  });

  test('n’exécute jamais le contenu de .env', async (t) => {
    const app = await installedServer(t);
    const witness = path.join(app.server, 'temoin');
    app.setEnv(`BACKUP_KEEP=$(touch ${witness})`);
    assert.equal((await app.script('backup.sh')).code, 1);
    assert.equal(existsSync(witness), false);
  });
});
