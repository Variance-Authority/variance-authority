/// <depends path="./budget-admission.json" />
/// <depends path="./evidence/BudgetAdmission.tla" />
/// <depends path="../../packages/cli/src/commands/__fixtures__/select-budget-contract.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
