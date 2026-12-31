/// <depends path="./queue-chain.json" />
/// <depends path="./evidence/QueueChain.tla" />
/// <depends path="./evidence/QueueCarry.tla" />
/// <depends path="./evidence/QueueHandoff.tla" />
/// <depends path="./evidence/QueueReuse.tla" />
/// <depends path="./evidence/ShardFold.tla" />
/// <depends path="../../packages/cli/src/commands/__fixtures__/queue-chain.cases.json" />
import { expect, it } from 'vitest';
import { explored } from '../tla-plan-explorer.mjs';

it('writes the committed cases, and reads no model the plan does not declare', async () => {
  expect(await explored(import.meta.url)).toEqual({ stale: [], undeclared: [] });
});
