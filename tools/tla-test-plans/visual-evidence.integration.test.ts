/// <depends path="./visual-evidence.json" />
/// <depends path="./evidence/VisualEvidence.tla" />
/// <depends path="../../packages/observe/src/visual-evidence.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
