import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const packageDirectory = path.resolve(directory, '..');

test('invalid CLI commands fail closed and never write protocol noise to stdout', () => {
  const result = spawnSync(process.execPath, ['src/cli.js', 'invalid-command'], {
    cwd: packageDirectory,
    encoding: 'utf8',
    env: { PATH: process.env.PATH || '' },
  });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Unknown command/);
  assert.doesNotMatch(result.stderr, /bot-token|totp|secret/i);
});
