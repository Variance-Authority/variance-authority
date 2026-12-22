// compass: variance-authority.reach
import { describe, expect, it } from 'vitest';
import type { SuiteChange } from '@variance-authority/sense/coverage-count';
import type { Coverage } from './coverage.js';
import { motionText } from './covering-motion-text.js';
import { formatCoverage } from './coverage-text.js';
import { formatReview } from './review-text.js';

/** An edit wrote a branch that may be the one the base's case ran, or not: no answer calls it lost, stopped or added. */

const CHANGE: SuiteChange = {
  gained: 0, lost: 0, hidden: 0, unmeasured: 0, unknownBefore: 0, thinned: 0,
  written: { regions: 0, run: 0 }, deleted: { regions: 0, run: 0 },
  unplaced: { base: { regions: 1, run: 1 }, now: { regions: 2, run: 2 } },
  arrived: { regions: 0, run: 0, files: [] }, departed: { regions: 0, run: 0, files: [], ran: [] }, testFiles: [], files: [],
};

/** One suite whose regions run went from 1 of 4 to 2 of 5. */
const ANSWER: Coverage = {
  at: '0b5b312c',
  count: { regions: 5, files: 1, run: 2, load: 0, none: 3, unjoined: 0, suites: [{ name: 'unit', kind: 'unit', run: 2, load: 0, regions: 5 }] },
  base: { regions: 4, files: 1, run: 1, load: 0, none: 3, unjoined: 0, suites: [{ name: 'unit', kind: 'unit', run: 1, load: 0, regions: 4 }] },
  suites: [{ suite: 'unit', kind: 'unit', from: 'now.bin', base: { from: 'base.bin', commit: 'cc25d6a6', change: CHANGE } }],
} as Coverage;

const MOVED = /no longer run|newly run|added region|started|stopped|No change/u;

describe('a region an edit leaves more than one place for, in words', () => {
  it('is said by covering to be not compared, with the cases it had', () => {
    const before = [{ id: 'panel.spec.ts > opens', file: 'panel.spec.ts', name: 'opens', stopped: false }];
    const moved = {
      regions: [], counts: { lost: 0, hidden: 0, thinned: 0, gained: 0 }, testFiles: [], unread: [], renumbered: [],
      unplaced: [{ file: 'src/panel.ts', kind: 'function', name: 'panel/when.arg0', startLine: 2, endLine: 4, before }],
    };

    expect(motionText({ base: { from: 'base.json', kind: 'record' }, moved })).toEqual([
      '',
      'Against base.json, no region is known to have moved.',
      'Not compared, 1 base region edited where the diff does not say which region it is now:',
      '  src/panel.ts 2-4 function panel/when.arg0 — was panel.spec.ts > opens',
    ]);
  });

  it('is said to have had no case at the base, when one now runs a region that may be it', () => {
    const moved = {
      regions: [], counts: { lost: 0, hidden: 0, thinned: 0, gained: 0 }, testFiles: [], unread: [], renumbered: [],
      unplaced: [{ file: 'src/panel.ts', kind: 'function', name: 'panel/when.arg0', startLine: 2, endLine: 4, before: [] }],
    };

    expect(motionText({ base: { from: 'base.json', kind: 'record' }, moved }).at(-1)).toBe(
      '  src/panel.ts 2-4 function panel/when.arg0 — no case ran it; one runs a region it may be now',
    );
  });

  it('is listed in the comment a review posts, and not among the regions no longer run', () => {
    const before = [{ id: 'panel.spec.ts > opens', file: 'panel.spec.ts', name: 'opens', stopped: false }];
    const moved = {
      regions: [], counts: { lost: 0, hidden: 0, thinned: 0, gained: 0 }, testFiles: [], unread: [],
      unplaced: [{ file: 'src/panel.ts', kind: 'function', name: 'panel/when.arg0', startLine: 2, endLine: 4, before }],
    };
    const comment = formatReview({
      from: 'f'.repeat(40), base: 'since', record: 'ran', files: [], suite: 1, motion: { base: { from: 'base.json', kind: 'record' }, moved },
    }, 'markdown');

    expect(comment).toContain('src/panel.ts 2-4 function panel/when.arg0 — was panel.spec.ts > opens');
    expect(comment).not.toMatch(MOVED);
  });

  it('is its own part of the coverage change, on both sides, and the parts add up', () => {
    const text = formatCoverage(ANSWER, 'text');
    const markdown = formatCoverage(ANSWER, 'markdown');

    for (const said of [text, markdown]) {
      expect(said).toContain('−1 had run in 1 region the edit left unplaced · +2 run in 2 regions it may be now');
      expect(said).not.toMatch(MOVED);
    }
    expect(markdown).toContain('1 region an edit left unplaced');
    expect(markdown).not.toContain('These parts add to');
  });

  it('is said on the coverage page, and is not a region that started or stopped', () => {
    const html = formatCoverage(ANSWER, 'html');
    const row = /data-row="change:unit".*?<\/div>/su.exec(html)![0];

    expect(row).toContain('1 region an edit left unplaced');
    expect(row).not.toMatch(MOVED);
  });
});
