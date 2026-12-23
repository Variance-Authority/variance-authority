import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

test('starts a package program and inline code', () => {
  execFileSync(resolve('../../../../../node_modules/.bin/tsc'), ['--version']);
  execFileSync(process.execPath, ['--eval', '0']);
}, 60_000);
