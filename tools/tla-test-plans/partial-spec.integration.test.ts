/// <depends path="./partial-spec.json" />
/// <depends path="./evidence/PartialSpec.tla" />
/// <depends path="../../packages/playwright-test/src/__fixtures__/partial-spec.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
