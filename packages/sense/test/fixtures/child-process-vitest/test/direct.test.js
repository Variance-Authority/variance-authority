import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

it('starts the program itself', () => {
  expect(spawnSync(process.execPath, [fileURLToPath(new URL('../src/program.mjs', import.meta.url))]).status).toBe(0);
});
