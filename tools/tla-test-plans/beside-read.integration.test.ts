/// <depends path="./beside-read.json" />
/// <depends path="./evidence/BesideRead.tla" />
/// <depends path="../../packages/cli/src/commands/__fixtures__/beside-read.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
