import { spawnSync } from 'node:child_process';

test('looks a program up after it changed PATH', () => {
  process.env.PATH = '/usr/bin:/bin';
  spawnSync('on-path');
}, 60_000);
