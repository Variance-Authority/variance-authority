/// <depends path="./sweep-history.json" />
/// <depends path="./evidence/SweepHistory.tla" />
/// <depends path="../../packages/server/src/sweep-history.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
