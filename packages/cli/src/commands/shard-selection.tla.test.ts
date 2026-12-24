import { vi } from 'vitest';
import sharded from '../../test/fixtures/sharded/vitest.config.js';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/shard-selection.cases.json' with { type: 'json' };
import { playShards } from './shard-selection.fixture.js';

vi.mock('ci-info', () => ({ isCI: false }));

type Sequencer = new (ctx: unknown) => { shard(files: readonly { moduleId: string }[]): Promise<{ moduleId: string }[]> };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/ShardSelection.tla */
replays('places each selected file in the start it belongs to, or stops: $scenario, $count shards', cases, async (question) =>
  playShards(async (root, shard, files) => {
    const Selecting = sharded(root).test!.sequence!.sequencer as unknown as Sequencer;
    const taken = await new Selecting({ config: { shard }, state: { getPaths: () => files } }).shard(files.map((moduleId) => ({ moduleId })));
    return taken.map(({ moduleId }) => moduleId);
  }, distinct, question), 60_000);
