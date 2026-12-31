/// <depends path="./proves-served-text.json" />
/// <depends path="./evidence/ProvesServedText.tla" />
/// <depends path="../../packages/sense/src/janus/served-text.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
