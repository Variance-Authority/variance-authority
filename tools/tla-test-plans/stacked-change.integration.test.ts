/// <depends path="./stacked-change.json" />
/// <depends path="./evidence/StackedChange.tla" />
/// <depends path="../../packages/cli/src/commands/__fixtures__/stacked-change.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
