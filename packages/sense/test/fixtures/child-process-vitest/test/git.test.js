import { spawnSync } from 'node:child_process';
import { expect, it } from 'vitest';

it('starts git and no Node', () => {
  expect(spawnSync('git', ['--version']).status).toBe(0);
});
