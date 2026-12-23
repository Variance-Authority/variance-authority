import { exec, execFile, execFileSync, execSync, fork, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

const program = (name) => resolve('programs', `${name}.mjs`);

test('starts a program every way Node has', async () => {
  await once(spawn(process.execPath, [program('spawn')]), 'close');
  await once(exec(`cd programs && NODE_NO_WARNINGS=1 node "${program('exec')}"`), 'close');
  await once(execFile('node', ['--conditions', 'development', program('exec-file')]), 'close');
  await promisify(execFile)(process.execPath, [program('promisified')]);
  await once(fork(program('fork'), { silent: true }), 'close');
  spawnSync(process.execPath, ['spawn-sync.mjs'], { cwd: resolve('programs') });
  execSync(`node ${program('exec-sync')}`);
  execFileSync(process.execPath, [program('exec-file-sync')]);
}, 60_000);
