import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('../app/git-checkout-cache.sh', import.meta.url));

function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

test('shared checkout fetches once, preserves the exact SHA, and supports rollback', async () => {
  const scratch = path.resolve('tmp');
  fs.mkdirSync(scratch, { recursive: true });
  const root = fs.mkdtempSync(path.join(scratch, 'checkout-cache-'));
  try {
    const origin = path.join(root, 'origin');
    const cache = path.join(root, 'git-cache');
    fs.mkdirSync(origin);
    git(origin, 'init', '--quiet');
    git(origin, 'config', 'user.email', 'test@example.invalid');
    git(origin, 'config', 'user.name', 'Git cache test');
    const binary = randomBytes(2 * 1024 * 1024);
    fs.writeFileSync(path.join(origin, 'large.bin'), binary);
    fs.writeFileSync(path.join(origin, 'revision.txt'), 'first');
    git(origin, 'add', '.');
    git(origin, 'commit', '-qm', 'Initial snapshot');
    const first = git(origin, 'rev-parse', 'HEAD');

    async function fetch(name, sha) {
      const workspace = path.join(root, name);
      fs.mkdirSync(workspace);
      git(workspace, 'init', '--quiet');
      git(workspace, 'remote', 'add', 'origin', pathToFileURL(origin).href);
      const { stdout } = await exec('/bin/sh', [script, cache, '1', sha], { cwd: workspace });
      git(workspace, 'checkout', '--detach', sha);
      assert.equal(git(workspace, 'rev-parse', 'HEAD'), sha);
      assert.deepEqual(fs.readFileSync(path.join(workspace, 'large.bin')), binary);
      return { workspace, stdout: stdout.trim() };
    }

    const replicas = await Promise.all([fetch('backend', first), fetch('web', first)]);
    assert.deepEqual(replicas.map(item => item.stdout).sort(), ['Git checkout cache hit', 'Git checkout cache synchronized']);

    fs.writeFileSync(path.join(origin, 'revision.txt'), 'second');
    git(origin, 'commit', '-qam', 'Incremental snapshot');
    const second = git(origin, 'rev-parse', 'HEAD');
    const updated = await fetch('updated', second);
    assert.equal(updated.stdout, 'Git checkout cache synchronized');
    assert.equal(git(updated.workspace, 'rev-list', '--count', 'HEAD'), '1');
    assert.equal(fs.readFileSync(path.join(updated.workspace, 'revision.txt'), 'utf8'), 'second');

    const rollback = await fetch('rollback', first);
    assert.equal(rollback.stdout, 'Git checkout cache hit');
    assert.equal(fs.readFileSync(path.join(rollback.workspace, 'revision.txt'), 'utf8'), 'first');
    await assert.rejects(fetch('missing-commit', 'a'.repeat(40)));
    assert.equal((await fetch('still-available', second)).stdout, 'Git checkout cache hit');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
