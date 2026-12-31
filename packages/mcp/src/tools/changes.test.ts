import { describe, expect, it } from 'vitest';
import type { RenderIdentity } from '@variance-authority/core/format';
import type { ObservationRecord, RunReport } from '@variance-authority/report';
import { changes } from './changes.js';

/**
 * The scenario this tool exists for: a token bump across a component library.
 *
 * Not a unit test on the grouping — that is asserted next door, on the function
 * that does it. What is asserted here is the *answer*, because the answer is the
 * product. The design criterion for everything in this package is "does this
 * help an agent fix the thing", and an agent is helped by a first line that
 * turns forty subjects into three decisions and by a command it can run without
 * deriving a digest it might derive wrong.
 */

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@131.0.0',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: [],
};

const BRAND = 'v1:11111111111111111111111111111111';
const RADIUS = 'v1:22222222222222222222222222222222';

/**
 * Thirty-one stories move because `Button` picked up a new brand colour, three
 * because a radius token moved in `Card`, and one story renders both — so it is
 * the one no bulk action may touch.
 */
const OBSERVATIONS: readonly ObservationRecord[] = [
  ...Array.from({ length: 31 }, (_, index): ObservationRecord => ({
    subject: `story:button-${index}`,
    verdict: 'changed',
    because: 'a token moved',
    changedPixels: 120,
    regions: [
      {
        x: 0, y: 0, width: 40, height: 20, pixels: 120, cause: true,
        component: 'Button', file: 'src/Button.tsx', fingerprint: BRAND,
      },
    ],
    images: { after: 'images/after.png' },
  })),
  ...Array.from({ length: 3 }, (_, index): ObservationRecord => ({
    subject: `story:card-${index}`,
    verdict: 'changed',
    because: 'a token moved',
    changedPixels: 60,
    regions: [
      {
        x: 0, y: 0, width: 30, height: 30, pixels: 60, cause: true,
        component: 'Card', file: 'src/Card.tsx', fingerprint: RADIUS,
      },
    ],
    images: { after: 'images/after.png' },
  })),
  {
    subject: 'story:both',
    verdict: 'changed',
    because: 'two tokens moved',
    changedPixels: 180,
    regions: [
      {
        x: 0, y: 0, width: 40, height: 20, pixels: 120, cause: true,
        component: 'Button', file: 'src/Button.tsx', fingerprint: BRAND,
      },
      {
        x: 0, y: 40, width: 30, height: 30, pixels: 60, cause: true,
        component: 'Card', file: 'src/Card.tsx', fingerprint: RADIUS,
      },
    ],
    images: { after: 'images/after.png' },
  },
];

const REPORT: RunReport = {
  runVersion: 1,
  at: '2026-08-06T10:00:00.000Z',
  identity: IDENTITY,
  retention: 'durable',
  observations: OBSERVATIONS,
};

describe('sizing the review before starting it', () => {
  it('leads with the number of decisions, not the number of subjects', () => {
    const answer = changes.run(REPORT, {});

    // 35 changed subjects. Two decisions. That sentence is the tool.
    expect(answer.split('\n')[0]).toBe(
      '35 subject(s) changed, and they are 2 distinct change(s) — 2 of which can be decided in one action',
    );
  });

  it('names the component, the file, and the command that settles it', () => {
    const answer = changes.run(REPORT, {});

    expect(answer).toContain('Button');
    expect(answer).toContain('src/Button.tsx');
    // The digest is the one part of this answer an agent cannot derive from
    // anything else in the report, so it is printed as the command rather than
    // as a field to assemble one from.
    expect(answer).toContain(`variance accept --shape ${BRAND}`);
  });

  it('says out loud where a bulk accept would overreach', () => {
    const answer = changes.run(REPORT, {});

    // `story:both` renders both changes. Accepting either shape there promotes
    // the other without review, and `accept --shape` refuses it — so the tool
    // says so here, and the agent proposes a command that will work instead of
    // one that will be refused.
    expect(answer).toContain('reaches 32 subject(s); one action settles 31');
    expect(answer).toContain(
      'in the other 1, something else also moved, so accepting this shape there would ' +
        'promote a difference nobody reviewed',
    );
  });

  it('does not say something else moved where the run cut the region list short', () => {
    const cut = { ...OBSERVATIONS[0]!, subject: 'story:cut', truncated: { regions: 3, pixels: 40 } };
    const unrecorded = 'the run did not record every region, so this shape may not be the whole change there';

    const alone = changes.run({ ...REPORT, observations: [cut] }, {});
    expect(alone).toContain('reaches 1 subject(s); one action settles 0');
    expect(alone).toContain(`in the other 1, ${unrecorded}`);
    expect(alone).not.toContain('something else');
    expect(alone).not.toContain('accept --shape');

    const both = changes.run({ ...REPORT, observations: [...OBSERVATIONS, cut] }, { component: 'Button' });
    expect(both).toContain('in 1, something else also moved');
    expect(both).toContain(`in 1, ${unrecorded}`);
  });

  it.each([
    ['did not reproduce by itself', { alone: { reproduced: false, because: 'it follows another subject' } }],
    ['read two ways', { unstable: { because: 'two readings disagreed', components: [], bands: [] } }],
  ])('offers no command for a shape in subjects whose change %s', (_, over) => {
    const refused = [0, 1].map((index) => ({ ...OBSERVATIONS[index]!, ...over }));

    const alone = changes.run({ ...REPORT, observations: refused }, {});
    expect(alone).toContain('0 of which can be decided in one action');
    expect(alone).toContain('reaches 2 subject(s); one action settles 0');
    expect(alone).toContain('in the other 2, `accept` would refuse the change');
    expect(alone).not.toContain('accept --shape');

    const beside = changes.run({ ...REPORT, observations: [...refused, OBSERVATIONS[2]!] }, {});
    expect(beside).toContain('reaches 3 subject(s); one action settles 1');
    expect(beside).toContain(`variance accept --shape ${BRAND}`);
  });

  it('puts the change that finishes more of the review first', () => {
    const answer = changes.run(REPORT, {});

    expect(answer.indexOf('Button')).toBeLessThan(answer.indexOf('Card'));
  });
});

describe('the role a change is given', () => {
  const one = (region: { readonly component?: string }): string =>
    changes.run(
      {
        ...REPORT,
        observations: [
          {
            subject: 'home',
            verdict: 'changed',
            because: 'only its colour changed',
            changedPixels: 4_459,
            regions: [{ x: 24, y: 138, width: 127, height: 39, pixels: 4_459, cause: false, fingerprint: BRAND, ...region }],
          },
        ],
      },
      {},
    );

  it('gives none to a change no component owns', () => {
    expect(one({})).toContain('\n(grouped by pixel shape; no component resolved)\n');
    expect(one({})).not.toContain('collateral');
  });

  it('calls a component that is not a cause collateral', () => {
    expect(one({ component: 'Stack' })).toContain('[collateral] Stack');
  });
});

describe('answering about a component that is not in the run', () => {
  it('separates "not this component" from "nothing was grouped"', () => {
    // Two different next moves for an agent. Collapsing them into one sentence
    // sends it down the wrong one: it either goes looking for a component that
    // did not change, or it concludes the run has no shapes when it has plenty.
    expect(changes.run(REPORT, { component: 'Avatar' })).toContain(
      'No change in this run is attributed to Avatar',
    );
    expect(changes.run(REPORT, { component: 'Avatar' })).toContain('Button, Card');

    const ungrouped: RunReport = {
      ...REPORT,
      observations: [
        {
          subject: 'story:unread',
          verdict: 'changed',
          because: 'pixels moved',
          changedPixels: 10,
          regions: [{ x: 0, y: 0, width: 5, height: 2, pixels: 10, cause: false }],
        },
      ],
    };

    expect(changes.run(ungrouped, { component: 'Avatar' })).toContain(
      'no grouped changes at all',
    );

    // A shape needs the markup, not a retention mode: an ephemeral pair whose
    // collector gave a snapshot is grouped like any other run.
    const unread = changes.run(ungrouped, {});
    expect(unread).toContain('because the run read no markup for them');
    expect(unread).toContain('only their accessibility tree changed: story:unread');
    expect(unread).not.toContain('ephemeral');
  });

  it('explains what an ungrouped subject means rather than listing it bare', () => {
    const mixed: RunReport = {
      ...REPORT,
      observations: [
        ...OBSERVATIONS,
        {
          subject: 'story:unread',
          verdict: 'changed',
          because: 'pixels moved',
          changedPixels: 10,
          regions: [{ x: 0, y: 0, width: 5, height: 2, pixels: 10, cause: false }],
        },
      ],
    };

    const answer = changes.run(mixed, {});

    // "Not grouped" with no explanation reads as a defect in the tool. It is a
    // property of the run: it read no markup for the subject, so there is no
    // shape to group on, and those subjects genuinely have to be read one at a
    // time. Every run has a document, so the reason is never its absence.
    expect(answer).toContain('Not grouped (1): story:unread');
    expect(answer).toContain('because the run read no markup for them');
    expect(answer).not.toContain('without a document');
  });
});

describe('a run with nothing to decide', () => {
  it('does not print an empty list under a confident heading', () => {
    const clean: RunReport = {
      ...REPORT,
      observations: [
        { subject: 'story:a', verdict: 'unchanged', because: '', changedPixels: 0, regions: [] },
      ],
    };

    expect(changes.run(clean, {})).toBe('nothing changed');
  });
});
