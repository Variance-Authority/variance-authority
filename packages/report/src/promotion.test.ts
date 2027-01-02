import { describe, expect, it } from 'vitest';
import { greenBecause } from './declarations.js';
import type { ObservationRecord } from './format.js';
import { promotionOf, selectByShape, whyNotWhole } from './promotion.js';

/**
 * These rules used to live inside `accept`, where the only way to ask them was
 * to promote something.
 *
 * They are asserted here now because a second caller exists — an agent asking
 * *what would accepting this record* — and the whole value of that answer is
 * that it cannot disagree with the command. So what is pinned below is the part
 * two callers could drift on: which subjects are refused, and in which order the
 * refusals are decided.
 */

const changed = (subject: string, extra: Partial<ObservationRecord> = {}): ObservationRecord => ({
  subject,
  verdict: 'changed',
  because: 'pixels moved',
  changedPixels: 10,
  regions: [],
  images: { after: `candidates/${subject}.png` },
  ...extra,
});

describe('what may become a baseline', () => {
  it('promotes a changed subject and carries the candidate it would promote', () => {
    const promotion = promotionOf(changed('story:a'));

    expect(promotion.kind).toBe('promotable');
    // The candidate rides on the answer rather than being read again by the
    // caller: two readings of one fact are two answers waiting to differ.
    expect(promotion.kind === 'promotable' && promotion.from).toBe('candidates/story:a.png');
  });

  it('keeps "already the baseline" apart from "refused"', () => {
    const promotion = promotionOf({
      subject: 'story:a',
      verdict: 'unchanged',
      because: '',
      changedPixels: 0,
      regions: [],
    });

    // Not a refusal. The two hundred and ninety-eight subjects a run did not
    // change are the ordinary case, and printing them as failures buries the
    // handful that are.
    expect(promotion.kind).toBe('already-baseline');
  });

  it('has nothing to accept in a difference already accepted on this pull request', () => {
    const entry = { ...changed('story:a'), verdict: 'ignored' as const, signals: { document: 'changed' as const, accepted: 'changed' as const } };

    expect(promotionOf(entry)).toMatchObject({ kind: 'already-accepted', because: expect.stringContaining('already accepted') });
    expect(greenBecause(entry)).toEqual({ kind: 'accepted', was: 'changed' });
    expect(whyNotWhole(entry)).toContain('already accepted');
  });

  it('asks about instability before it asks about the verdict', () => {
    const promotion = promotionOf({
      subject: 'story:a',
      verdict: 'unchanged',
      because: '',
      changedPixels: 0,
      regions: [],
      unstable: { components: [], bands: ['content'], because: 'two readings disagreed' },
    });

    // A subject that read two ways and settled on `unchanged` is not a subject
    // that did not change — the same baseline was reached twice and answered
    // twice. "Already the baseline" here would hide the only diagnostic that
    // makes it refusable.
    expect(promotion.kind).toBe('refused');
    expect(promotion.kind === 'refused' && promotion.because).toContain('two readings disagreed');
  });

  it('does not refuse instability a declaration absorbed', () => {
    const promotion = promotionOf(
      changed('story:a', {
        unstable: {
          components: [],
          bands: ['texture'],
          because: 'two readings disagreed',
          absorbed: { rule: 'sensitivity', level: 'layout' },
        },
      }),
    );

    // A route declared `layout` said in its config that it does not assert on
    // what the page is painted with. Refusing here would make the declaration
    // worthless.
    expect(promotion.kind).toBe('promotable');
  });

  it('refuses a difference that vanishes in a clean world', () => {
    const promotion = promotionOf(
      changed('story:a', {
        alone: { reproduced: false, because: 'the difference is gone when it runs alone' },
      }),
    );

    expect(promotion.kind).toBe('refused');
    expect(promotion.kind === 'refused' && promotion.because).toContain(
      'Accepting it would make the leak the baseline',
    );
  });

  it('promotes the sidecar for a subject that occupies no pixels', () => {
    // The whole point of the pixel-less tier. This subject reached a `changed`
    // verdict on its document alone; refusing it for want of a PNG would leave
    // it observable on every run and baselinable on none.
    const promotion = promotionOf(
      changed('story:a', { images: { record: 'images/story%3Aa.after.json' } }),
    );

    expect(promotion).toEqual({ kind: 'promotable', from: 'images/story%3Aa.after.json' });
  });

  it('prefers the image over the sidecar when the subject has both', () => {
    const promotion = promotionOf(
      changed('story:a', {
        images: { record: 'images/story%3Aa.after.json', after: 'images/story%3Aa.after.png' },
      }),
    );

    expect(promotion).toEqual({ kind: 'promotable', from: 'images/story%3Aa.after.png' });
  });

  it('refuses a subject the run recorded no image for', () => {
    const unrendered = promotionOf(changed('story:b', { images: {} }));
    expect(unrendered.kind === 'refused' && unrendered.because).toContain('the run recorded no image for it');
  });

  it('promotes a change painted under another machine or recipe like any other change', () => {
    // An upgrade or a migration moves many subjects at once; the identity that
    // moved is their cause, and accepting them is the same act as accepting any
    // change (ADR-0090).
    for (const identity of ['machine', 'recipe'] as const) {
      const moved: ObservationRecord = {
        subject: 'story:a',
        verdict: 'changed',
        because: 'painted under another identity; 12 pixels differ',
        changedPixels: 12,
        regions: [],
        images: { after: 'images/story%3Aa.after.png' },
        signals: { document: 'unchanged', identity, moved: ['engine chromium@131 → chromium@132'] },
      };
      expect(promotionOf(moved)).toEqual({ kind: 'promotable', from: 'images/story%3Aa.after.png' });
    }
  });

  it('re-stamps an unchanged subject under a moved identity, so the cause is named once', () => {
    // Left under the old identity, the subject names the same upgrade on every
    // run after it was accepted, and the avalanche never ends.
    const unmoved: ObservationRecord = {
      subject: 'story:a',
      verdict: 'unchanged',
      because: 'painted under another recipe; no pixels differ',
      changedPixels: 0,
      regions: [],
      images: { after: 'images/story%3Aa.after.png' },
      signals: { identity: 'recipe', moved: ['rasterization e5ed66c6 → 865368fe'] },
    };
    expect(promotionOf(unmoved)).toEqual({ kind: 'promotable', from: 'images/story%3Aa.after.png' });

    // Without an image to re-stamp from it is still the baseline, not a refusal.
    const { images, ...imageless } = unmoved;
    void images;
    expect(promotionOf(imageless).kind).toBe('already-baseline');
  });

  it('re-stamps an unchanged subject whose baseline kept no snapshot, so it records one', () => {
    // Nothing was joined, so no sentence complained; the first change after it
    // would be attributed against one render, and the baseline would never say
    // where its nodes were.
    const unrecorded: ObservationRecord = {
      subject: 'story:a',
      verdict: 'unchanged',
      because: 'no pixels differ',
      changedPixels: 0,
      regions: [],
      images: { after: 'images/story%3Aa.after.png' },
      signals: { document: 'unchanged', snapshot: 'unrecorded' },
    };
    expect(promotionOf(unrecorded)).toEqual({ kind: 'promotable', from: 'images/story%3Aa.after.png' });
  });

  it('re-stamps an unchanged subject read from an earlier layout, so accepting moves it', () => {
    // Left alone, the baseline stays at a path no reviewer can read, and every
    // run reads it from there again.
    const relocated: ObservationRecord = {
      subject: 'story:a',
      verdict: 'unchanged',
      because: 'no pixels differ',
      changedPixels: 0,
      regions: [],
      images: { after: 'images/story%3Aa.after.png' },
      signals: { document: 'unchanged', relocated: { from: 'v1-abc/story-a', to: 'A/Primary-chromium' } },
    };
    expect(promotionOf(relocated)).toEqual({ kind: 'promotable', from: 'images/story%3Aa.after.png' });
  });
});

describe('which subjects one shape can settle', () => {
  const region = (fingerprint?: string) => ({
    x: 0, y: 0, width: 4, height: 4, pixels: 16, cause: true,
    ...(fingerprint === undefined ? {} : { fingerprint }),
  });

  const OBSERVATIONS: readonly ObservationRecord[] = [
    changed('story:whole', { regions: [region('v1:aaa')] }),
    changed('story:mixed', { regions: [region('v1:aaa'), region('v1:bbb')] }),
    changed('story:unnamed', { regions: [region('v1:aaa'), region()] }),
    changed('story:elsewhere', { regions: [region('v1:bbb')] }),
    changed('story:regionless', { regions: [] }),
    changed('story:capped', {
      regions: [region('v1:aaa')],
      truncated: { regions: 3, pixels: 900 },
    }),
  ];

  it('splits whole from partial and leaves regionless subjects out of both', () => {
    const selected = selectByShape(OBSERVATIONS, new Set(['v1:aaa']));

    expect(selected.whole.map((observation) => observation.subject)).toEqual(['story:whole']);
    expect(selected.partial.map((observation) => observation.subject)).toEqual([
      'story:mixed',
      'story:unnamed',
      'story:capped',
    ]);
    // A subject with no region is not evidence about this shape in either
    // direction, so it is in neither list.
    expect([...selected.whole, ...selected.partial].map((o) => o.subject)).not.toContain(
      'story:regionless',
    );
  });

  it('refuses a subject whose region list was capped, however its regions look', () => {
    // Regions the run found and chose not to record could be anything. "Every
    // recorded region carries this shape" is not "this shape is the whole change".
    expect(whyNotWhole(OBSERVATIONS[5] as ObservationRecord)).toContain('did not record every region');
    expect(whyNotWhole(OBSERVATIONS[1] as ObservationRecord)).toContain(
      'something else also moved',
    );
  });
});

describe('what a pull request records when it keeps its own accepts', () => {
  const ruled = changed('story:a', { verdict: 'ignored' });
  const restamped = changed('story:a', { verdict: 'unchanged', changedPixels: 0, signals: { document: 'unchanged', snapshot: 'unrecorded' } });

  it('records a changed subject, as a baseline would', () => {
    expect(promotionOf(changed('story:a'), 'pull-request')).toEqual(promotionOf(changed('story:a')));
  });

  it('records nothing for a difference a rule absorbed, which nobody was asked about', () => {
    expect(promotionOf(ruled).kind).toBe('promotable');
    expect(promotionOf(ruled, 'pull-request')).toEqual({ kind: 'settled-by-rule', because: expect.stringContaining('a rule absorbed') });
    expect(whyNotWhole(ruled, 'pull-request')).toContain('a rule absorbed');
  });

  it('leaves an unchanged subject whose record is out of date for the base to re-stamp', () => {
    expect(promotionOf(restamped).kind).toBe('promotable');
    expect(promotionOf(restamped, 'pull-request').kind).toBe('already-baseline');
  });
});
