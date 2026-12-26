import { describe, expect, it } from 'vitest';
import { suitePlan } from './ci-plan.mjs';

const full = { by: 'recorded', shards: 3, matrix: ['1/3', '2/3', '3/3'], wall: 220_000, files: 90 };
const selected = (wall: number, files = 80) => ({ by: 'recorded', shards: 1, matrix: ['1/1'], wall, files });

describe('CI runs the selection of a pull request, and a push whole', () => {
  it('shards a broad selection rather than running the whole suite', () => {
    const broad = { by: 'recorded', shards: 2, matrix: ['1/2', '2/2'], wall: 180_000, files: 80 };
    expect(suitePlan('chromium', full, broad)).toEqual([
      { suite: 'chromium', mode: 'selected', shard: '1/2' },
      { suite: 'chromium', mode: 'selected', shard: '2/2' },
    ]);
  });
  it('runs the selection when it misses the budget: a pull request never runs more than its change reaches', () => {
    expect(suitePlan('chromium', full, selected(460_000))).toEqual([{ suite: 'chromium', mode: 'selected', shard: '1/1' }]);
  });
  it('runs a selection of one job as the shard 1/1, which reads the record plan priced, including a tie', () => {
    for (const wall of [120_000, 220_000]) {
      expect(suitePlan('unit', full, selected(wall))).toEqual([{ suite: 'unit', mode: 'selected', shard: '1/1' }]);
    }
  });
  it('starts an empty selection as the shard `1/1`, which passes with no files', () => {
    const none = { by: 'recorded', shards: 0, matrix: [], wall: 0, files: 0 };
    expect(suitePlan('unit', full, none)).toEqual([{ suite: 'unit', mode: 'selected', shard: '1/1' }]);
  });
  it('runs the selection in the shards configured for an unrecorded suite when nothing prices it', () => {
    const unpriced = { by: 'unrecorded', shards: 2, matrix: ['1/2', '2/2'] };
    for (const whole of [full, unpriced]) {
      expect(suitePlan('unit', whole, unpriced)).toEqual([
        { suite: 'unit', mode: 'selected', shard: '1/2' }, { suite: 'unit', mode: 'selected', shard: '2/2' },
      ]);
    }
  });
  it('runs the whole suite only where no selection was asked for, as a push to `main` asks for none', () => {
    expect(suitePlan('unit', full, undefined).map((leg: { mode: string }) => leg.mode)).toEqual(['whole', 'whole', 'whole']);
  });
  it('runs a whole run of one job as the shard `1/1`, as every other job runs', () => {
    expect(suitePlan('integration', { ...full, shards: 1, matrix: ['1/1'] })).toEqual([{ suite: 'integration', mode: 'whole', shard: '1/1' }]);
  });
});
