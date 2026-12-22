import { describe, expect, it } from 'vitest';
import { commitsOf, keptByMove, moveRefused, offLine, type Ancestry, type Moving } from './kept-by-move.js';

// One file, `a`, that the checkout's run at `ran` finished, moving onto a newer milestone.
const FILE = 'test/a.test.ts';
const PINNED = { commit: 'pin', mainline: 'main' } as Moving['layer']['pinned'];

/** What git says of `ran` for each way it can stand to the milestone. */
const GIT = {
  since: { said: { holdsMilestone: true, inMilestone: undefined, holdsPin: undefined }, shallow: false },
  before: { said: { holdsMilestone: false, inMilestone: true, holdsPin: undefined }, shallow: false },
  apart: { said: { holdsMilestone: false, inMilestone: false, holdsPin: true }, shallow: false },
  'apart in a cut history': { said: { holdsMilestone: false, inMilestone: false, holdsPin: true }, shallow: true },
  unknown: { said: { holdsMilestone: undefined, inMilestone: undefined, holdsPin: undefined }, shallow: false },
} satisfies Record<string, { said: Ancestry; shallow: boolean }>;

function kept(at: keyof typeof GIT, moving: Partial<Moving> = {}) {
  const held = { layer: { pinned: PINNED, ran: [{ commit: 'ran', files: [FILE] }] } as Moving['layer'], commit: 'ran', runs: undefined, ...moving };
  const { whole, partly, ran, dropped } = keptByMove({
    tests: [FILE],
    sameProbes: true,
    to: { commit: 'new', tests: [FILE], runs: undefined },
    // The old pin is behind the milestone; every other commit the decision asks to have placed stands where `ran` does.
    git: new Map([...commitsOf(held)].map((commit) => [commit, commit === PINNED!.commit ? GIT.before.said : GIT[at].said])),
    shallow: GIT[at].shallow,
    ...held,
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
    { why: 'unplaceable', at: 'apart in a cut history' },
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

  it('keeps every case of a file a results-only run landed, though a later run ran one of them alone', () => {
    const ledger = { pinned: PINNED, ran: [{ commit: 'ran', files: [FILE] }] };
    const runs = { commit: 'ran', over: 'pin', runs: 1, standing: [{ commit: 'pin', files: [FILE] }], landings: [{ files: [], partly: [FILE], cases: { [FILE]: ['x'] } }] } as unknown as Moving['runs'];

    expect(kept('since', { layer: ledger as Moving['layer'], runs })).toMatchObject({ whole: [], partly: [FILE] });
    expect(kept('since', { layer: { ...ledger, cased: ledger.ran } as Moving['layer'], runs })).toMatchObject({ whole: [FILE], partly: [] });
  });

  it('drops a file the record holds no row of', () => {
    expect(kept('since', { tests: [] })).toMatchObject({ whole: [], ran: [], dropped: [[FILE, 'no-row']] });
  });
});

describe('whether a record moves', () => {
  const to = { commit: 'new', mainline: 'main' };
  const pinnedAt = (pinned: Moving['layer']['pinned']) => ({ pinned, ran: [] }) as unknown as Moving['layer'];

  it.each([
    { why: 'unpinned', layer: undefined },
    { why: 'current', layer: pinnedAt(to) },
    { why: 'other-mainline', layer: pinnedAt({ commit: 'pin', mainline: 'release' }) },
    { why: undefined, layer: pinnedAt({ ...to, partial: true }) },
    { why: undefined, layer: pinnedAt({ commit: 'pin', mainline: 'main' }) },
  ])('answers $why from the ledger alone', ({ why, layer }) => {
    expect(moveRefused(layer, to)).toBe(why);
  });

  it.each([
    { why: undefined, inHead: true, holdsPin: true },
    { why: 'not-ancestor', inHead: false, holdsPin: true },
    { why: 'behind', inHead: true, holdsPin: false },
    { why: 'unknown', inHead: undefined, holdsPin: true },
    { why: 'unknown', inHead: true, holdsPin: undefined },
  ])('answers $why where HEAD holds the milestone: $inHead, and the milestone holds the pin: $holdsPin', ({ why, inHead, holdsPin }) => {
    expect(offLine(inHead, holdsPin)).toBe(why);
  });
});
