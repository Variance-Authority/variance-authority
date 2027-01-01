import { describe, expect, it } from 'vitest';
import type { RenderIdentity } from '@variance-authority/core/format';
import type { ObservationRecord } from '@variance-authority/report';
import { docketOf } from './docket.js';

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@132',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: ['Inter/400/normal/sha256-abc'],
};

function moved(subject: string, signals: NonNullable<ObservationRecord['signals']>): ObservationRecord {
  return { subject, verdict: 'unchanged', because: 'no pixels differ', changedPixels: 0, regions: [], signals };
}

describe('the moves of an avalanche', () => {
  it('lists the move that reached the most subjects first', () => {
    // An upgrade and a recipe change in one run: the reviewer reads the bigger
    // avalanche first, whichever cause the report happened to meet first.
    const recipe = { identity: 'recipe' as const, moved: ['stabilization abc → def'] };
    const engine = { identity: 'machine' as const, moved: ['engine chromium@131 → chromium@132'] };
    const docket = docketOf({
      runVersion: 1,
      at: '2026-08-01T10:00:00.000Z',
      identity: IDENTITY,
      retention: 'durable',
      observations: [moved('story:a', recipe), moved('story:b', engine), moved('story:c', engine)],
      notObserved: [],
    });

    expect(docket.moves.map((move) => [move.moved, move.unchanged])).toEqual([
      [engine.moved, 2],
      [recipe.moved, 1],
    ]);
  });
});

describe('a subject with several causes', () => {
  const region = (component: string, pixels: number, cause: boolean) => ({
    x: 0, y: 0, width: 10, height: 10, pixels, component, file: `src/${component}.tsx:1`, cause,
  });
  const docketOver = (...regions: ReturnType<typeof region>[]) =>
    docketOf({
      runVersion: 1,
      at: '2026-08-01T10:00:00.000Z',
      identity: IDENTITY,
      retention: 'durable',
      observations: [
        { subject: 'plans', verdict: 'changed', because: 'differs', changedPixels: 1, regions },
      ],
      notObserved: [],
    });

  it('names each component the run marked as a cause once, and counts only the rest as collateral', () => {
    const docket = docketOver(
      region('Notice', 900, true),
      region('Button', 300, true),
      region('Card', 40, true),
      region('Card', 50, true),
      region('Price', 700, false),
    );

    expect(docket.causes.map(({ label, files, subjects, namedIn, pixels }) => ({ label, files, subjects, namedIn, pixels }))).toEqual([
      { label: 'Notice', files: ['src/Notice.tsx:1'], subjects: ['plans'], namedIn: ['plans'], pixels: 900 },
      { label: 'Button', files: ['src/Button.tsx:1'], subjects: ['plans'], namedIn: ['plans'], pixels: 300 },
      { label: 'Card', files: ['src/Card.tsx:1'], subjects: ['plans'], namedIn: ['plans'], pixels: 90 },
    ]);
    expect(docket.collateral).toMatchObject({ regions: 1, pixels: 700, components: 1, subjects: 1 });
    expect(docket.reviewable).toBe(1);
  });

  it('takes the largest region alone when the run marked none as a cause', () => {
    const docket = docketOver(region('Notice', 900, false), region('Button', 300, false));

    expect(docket.causes.map(({ label, namedIn }) => [label, namedIn])).toEqual([['Notice', []]]);
    expect(docket.collateral).toMatchObject({ regions: 1, pixels: 300 });
  });
});
