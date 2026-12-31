/// <depends path="./stability-sweep.json" />
/// <depends path="./evidence/StabilitySweep.tla" />
/// <depends path="../../packages/cli/src/stability-sweep.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
