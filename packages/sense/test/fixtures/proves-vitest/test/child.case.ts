import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { greet } from '../src/child.mjs';

// The case reaches the function here and reads it only through a process of its own.
it('greets in a process of its own', () => {
  greet('ann');
  const said = execFileSync(process.execPath, ['--input-type=module', '-e', `import { greet } from ${JSON.stringify(new URL('../src/child.mjs', import.meta.url).href)}; process.stdout.write(String(greet('bob')));`]);
  expect(said.toString()).toBe('hi bob');
});
