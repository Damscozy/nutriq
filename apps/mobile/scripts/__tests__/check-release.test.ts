import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

const script = path.join(__dirname, '..', 'check-release.js');

function check(code: string | null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-'));
  if (code !== null) fs.writeFileSync(path.join(dir, 'entry.hbc'), code);
  const { status, stderr } = spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true });
  return { status, stderr };
}

it('passes an app without secrets', () => {
  expect(check('https://api.example.com/api/v1').status).toBe(0);
});

it('stops an app that contains a key', () => {
  const { status, stderr } = check(`abc${'AKIA'}${'Q'.repeat(16)}def`);
  expect(status).toBe(1);
  expect(stderr).toContain('entry.hbc contains an AWS key');
});

it('does not pass when there was nothing to check', () => {
  expect(check(null).status).toBe(1);
});
