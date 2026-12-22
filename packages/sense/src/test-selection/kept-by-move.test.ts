import { describe, expect, it } from 'vitest';
import { keptByMove, type Moving, type ToMilestone } from './kept-by-move.js';

// One file, `a`, that the checkout's run at `ran` finished, moving onto a newer milestone.
const FILE = 'test/a.test.ts';
const PINNED = { commit: 'pin', mainline: 'main' } as Moving['layer']['pinned'];

function kept(at: ToMilestone, moving: Partial<Moving> = {}) {
  const { whole, partly, ran, dropped } = keptByMove({
    layer: { pinned: PINNED, ran: [{ commit: 'ran', files: [FILE] }] } as Moving['layer'],
    commit: 'ran',
    runs: undefined,
    tests: [FILE],
    sameProbes: true,
    toMilestone: () => at,
    sincePin: () => true,
    ...moving,
  });
  return { whole: [...whole], partly: [...partly.keys()], ran, dropped: [...dropped] };
}

describe('what a record keeps when it moves', () => {
  it('keeps a file whole where the run that finished it holds the milestone', () => {
    expect(kept('since')).toEqual({ whole: [FILE], partly: [], ran: [{ commit: 'ran', files: [FILE] }], dropped: [] });
  });

  it.each([
    { why: 'newer-record', at: 'before' },
    { why: 'unplaceable', at: 'apart' },
    { why: 'unplaceable', at: 'unknown' },
  ] as const)('leaves a file to the milestone as $why when its run stands $at', ({ why, at }) => {
    expect(kept(at)).toEqual({ whole: [], partly: [], ran: [], dropped: [[FILE, why]] });
  });

  it('keeps nothing across a change of probes, wherever the run stands', () => {
    expect(kept('since', { sameProbes: false })).toMatchObject({ whole: [], dropped: [[FILE, 'probes']] });
  });

  it('keeps a file off the milestone\'s line only where a carry verified it', () => {
    const layer = { pinned: PINNED, ran: [{ commit: 'ran', files: [FILE], carriedFrom: ['pushed'] }] } as Moving['layer'];

    expect(kept('apart', { layer })).toMatchObject({ whole: [FILE], ran: [{ carriedFrom: ['pushed', 'ran'] }], dropped: [] });
  });

  it('drops a file the record holds no row of', () => {
    expect(kept('since', { tests: [] })).toMatchObject({ whole: [], ran: [], dropped: [[FILE, 'no-row']] });
  });
});
