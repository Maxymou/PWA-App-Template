import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { installedServer, tempDir } from './helpers.mjs';

function archive(dir, files, link) {
  const content = path.join(dir, 'content');
  mkdirSync(content);
  for (const [name, value] of Object.entries(files)) writeFileSync(path.join(content, name), value);
  if (link) symlinkSync('/etc/passwd', path.join(content, link));
  const file = path.join(dir, 'archive.tar.gz');
  execFileSync('tar', ['-C', content, '-czf', file, '.']);
  return file;
}

describe('backup.sh et restore.sh', { concurrency: 4 }, () => {
  test('sauvegarde puis restaure les données', async (t) => {
    const app = await installedServer(t);
    const { code, stdout } = await app.script('backup.sh');
    assert.equal(code, 0);
    const file = stdout.trim();
    assert.equal(statSync(file).mode & 0o777, 0o600);

    app.setDocker('db', 'données abîmées');
    const result = await app.script('restore.sh', [file, '--yes']);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(app.docker('db'), 'données précieuses');
  });

  test('la rotation ne supprime que les sauvegardes de cette application', async (t) => {
    const app = await installedServer(t);
    const backups = path.join(app.server, 'backups');
    mkdirSync(backups);
    const others = ['autre-20200101-000000.tar.gz', 'demo-bis-20200101-000000.tar.gz', 'notes.txt'];
    const own = ['demo-20200101-000000.tar.gz', 'demo-20200102-000000.tar.gz'];
    for (const name of [...others, ...own]) writeFileSync(path.join(backups, name), '');
    app.setEnv('BACKUP_KEEP=2');
    assert.equal((await app.script('backup.sh')).code, 0);
    const left = app.backups();
    for (const name of others) assert.ok(left.includes(name), name);
    assert.ok(!left.includes(own[0]));
    assert.ok(left.includes(own[1]));
  });

  test('refuse une archive étrangère ou contenant un lien', async (t) => {
    const app = await installedServer(t);
    const samples = [
      archive(tempDir(t), { 'autre.txt': '' }),
      archive(tempDir(t), { 'app.db': 'x', 'script.sh': '' }),
      archive(tempDir(t), { 'app.db': 'x' }, 'schema.txt'),
    ];
    for (const file of samples) {
      assert.equal((await app.script('restore.sh', [file, '--yes'])).code, 1, file);
    }
    assert.equal(app.docker('db'), 'données précieuses');
  });

  test('garde les données actuelles si la base restaurée est corrompue', async (t) => {
    const app = await installedServer(t);
    const file = archive(tempDir(t), { 'app.db': 'corrompue', 'schema.txt': '1' });
    const result = await app.script('restore.sh', [file, '--yes']);
    assert.equal(result.code, 1);
    assert.equal(app.docker('db'), 'données précieuses');
    assert.match(app.docker('calls'), /compose up[^\n]*\n$/, 'l’application est redémarrée');
  });

  test('demande une confirmation', async (t) => {
    const app = await installedServer(t);
    const file = archive(tempDir(t), { 'app.db': 'autre', 'schema.txt': '1' });
    assert.equal((await app.script('restore.sh', [file])).code, 1);
    assert.equal(app.docker('db'), 'données précieuses');
  });
});
