import { expect, it } from 'vitest';
import { statusWithin } from './working-tree-changes.js';

it('asks git of every name, in command lines Windows takes', () => {
  const names = Array.from({ length: 2000 }, (_, at) => `packages/some/folder/file-${at}.ts`);
  const commands = [...statusWithin(names)].map((command) => command.slice(command.indexOf('--') + 1));
  expect(commands.flat()).toEqual(names);
  expect(commands.length).toBeGreaterThan(1);
  for (const command of commands) expect(command.join(' ').length).toBeLessThanOrEqual(16_000);
  // One name past the limit is still asked of.
  expect([...statusWithin(['x'.repeat(20_000), 'a'])]).toHaveLength(2);
});
