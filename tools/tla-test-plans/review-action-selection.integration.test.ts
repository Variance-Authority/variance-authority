/// <depends path="./review-action-selection.json" />
/// <depends path="./evidence/ReviewActionSelection.tla" />
/// <depends path="../../packages/cli/src/commands/__fixtures__/review-action-selection.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
