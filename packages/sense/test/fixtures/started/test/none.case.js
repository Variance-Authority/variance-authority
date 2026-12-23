import { execFileSync } from 'node:child_process';

test('starts a program that is not Node', () => {
  execFileSync('git', ['--version']);
}, 60_000);
