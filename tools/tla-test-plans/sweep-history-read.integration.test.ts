/// <depends path="./sweep-history-read.json" />
/// <depends path="./evidence/SweepHistoryRead.tla" />
/// <depends path="../../packages/tribunal/src/sweep-history-read.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
