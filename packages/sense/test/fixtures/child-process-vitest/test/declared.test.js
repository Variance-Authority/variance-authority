/// <depends path="../src/program.mjs" />
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

it('starts a program it declares', () => {
  expect(spawnSync(process.execPath, [fileURLToPath(new URL('../src/program.mjs', import.meta.url))]).status).toBe(0);
});
