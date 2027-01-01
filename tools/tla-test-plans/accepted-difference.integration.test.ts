/// <depends path="./accepted-difference.json" />
/// <depends path="./evidence/AcceptedDifference.tla" />
/// <depends path="../../packages/cli/src/commands/accepted-difference.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
