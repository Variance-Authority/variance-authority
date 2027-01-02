import type { RegionRecord } from '@variance-authority/report';
import { describe, expect, it } from 'vitest';
import { docket } from './review-read.js';
import type { SubjectView } from './review-types.js';

const region = (over: Partial<RegionRecord>): RegionRecord => ({
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  pixels: 86,
  cause: false,
  ...over,
});

describe('the pixels the docket counts as collateral', () => {
  it('are those of a component that is not a cause, and not those no component owns', () => {
    const home: SubjectView = {
      subject: 'home',
      verdict: 'changed',
      because: 'the rendered image differs from the baseline',
      changedPixels: 697,
      regions: [
        region({ component: 'Toggle', cause: true }),
        region({ component: 'Stack', pixels: 511 }),
        region({ pixels: 100 }),
      ],
      has: { before: true, after: true, diff: true },
      approvable: true,
      decision: null,
    };

    expect(docket([home])).toEqual([
      { component: 'Toggle', subjects: ['home'], pixels: 86, collateralPixels: 511 },
    ]);
    // Accepted already, so it is not work the docket has to list.
    expect(docket([{ ...home, verdict: 'ignored', signals: { accepted: 'changed' } }])).toEqual([]);
  });
});
