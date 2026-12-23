import { spawnSync } from 'node:child_process';

test('starts a program from a native module', () => {
  spawnSync(process.execPath, ['programs/helped.mjs']);
}, 60_000);
