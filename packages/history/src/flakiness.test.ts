import { describe, expect, it } from 'vitest';
import { accumulateFlakiness, describeFlakiness } from './flakiness.js';
import type { Instability } from './instability.js';
import type { RunRecord } from './observation.js';

/**
 * How often a subject has failed to read the same way twice.
 *
 * Every test here is about a number that is *believable when wrong*. A flake rate
 * with the wrong denominator, a "fixed" that counts calendar time instead of
 * examinations, an absorbed occurrence folded into the finding count — each one
 * produces a page that looks exactly like a correct one and sends somebody to the
 * wrong place for a day.
 */

function run(fields: Partial<RunRecord> = {}): RunRecord {
  return {
    project: 'shop',
    run: 'r1',
    commit: 'c1',
    profile: 'chromium',
    at: '2026-03-01T10:00:00.000Z',
    ...fields,
  };
}

function occurrence(fields: Partial<Instability> = {}): Instability {
  return {
    project: 'shop',
    subject: 'story:checkout--summary',
    component: 'Clock',
    band: 'content',
    profile: 'chromium',
    commit: 'c1',
    run: 'r1',
    at: '2026-03-01T10:00:00.000Z',
    ...fields,
  };
}

const SUBJECT = 'story:checkout--summary';

function sweep(fields: Partial<RunRecord> = {}): RunRecord {
  return run({ swept: true, examinedSubjects: [SUBJECT], ...fields });
}

describe('flakiness over a window', () => {
  it('divides by sweeps rather than by runs, because only a sweep asked', () => {
    // The defect this exists to prevent: a subject that flakes every single time
    // anybody looks, reported as flaking one run in ten, because the other nine
    // runs never read it twice at all.
    const failed = [
      sweep({ run: 'a', at: '2026-03-01T00:00:00.000Z' }),
      sweep({ run: 'b', at: '2026-03-02T00:00:00.000Z' }),
    ];
    const runs = [
      ...failed,
      ...Array.from({ length: 8 }, (_, index) =>
        run({ run: `q${index}`, swept: false, at: `2026-03-0${index + 1}T12:00:00.000Z` }),
      ),
    ];

    const answer = accumulateFlakiness({
      subject: SUBJECT,
      runs,
      examinations: failed.map((examined) => ({ ...examined, unstable: true })),
      occurrences: [
        occurrence({ run: 'a', at: '2026-03-01T00:00:00.000Z' }),
        occurrence({ run: 'b', at: '2026-03-02T00:00:00.000Z' }),
      ],
    });

    expect([answer.runs, answer.sweeps, answer.occurrences]).toEqual([10, 2, 2]);
    expect(answer.rate).toBe(1);
  });

  it('reports no rate at all when nothing ever swept, rather than zero', () => {
    // Absent, never zero. A rate of 0 next to a subject a run has just called
    // unstable is the sentence "this has never happened before", and nobody
    // reading it would know the question was not asked.
    const answer = accumulateFlakiness({
      subject: SUBJECT,
      runs: [run({ run: 'a' }), run({ run: 'b', at: '2026-03-02T00:00:00.000Z' })],
      occurrences: [occurrence({ run: 'a' })],
    });

    expect(answer.rate).toBeUndefined();
    expect(answer.occurrences).toBe(1);
    expect(describeFlakiness(answer)).toContain('no sweep in this window');
  });

  it('counts only the outcomes returned for this subject', () => {
    const measured = sweep({ run: 'examined' });
    const runs = [
      measured,
      { ...sweep({ run: 'other', at: '2026-03-02T00:00:00.000Z' }), examinedSubjects: ['story:other'] },
      { ...sweep({ run: 'missing', at: '2026-03-03T00:00:00.000Z' }), examinedSubjects: [] },
      run({ run: 'legacy', swept: true, at: '2026-03-04T00:00:00.000Z' }),
      run({ run: 'ordinary', swept: false, at: '2026-03-05T00:00:00.000Z' }),
    ];
    const answer = accumulateFlakiness({
      subject: SUBJECT, runs, occurrences: [occurrence({ run: 'examined' })],
      examinations: [{ ...measured, unstable: true }],
    });

    expect(answer).toMatchObject({ runs: 5, occurrences: 1, sweeps: 1, rate: 1, sweepsSince: 0 });
  });

  it('counts how many sweeps have not seen it since, which is what says "fixed"', () => {
    // "Unstable in 2 of 12" and "twice, and the last 9 sweeps were clean" are
    // opposite instructions. Counted in sweeps rather than in days, so a suite
    // that stopped running does not look increasingly healthy.
    const runs = [
      sweep({ run: 'old', at: '2026-03-01T00:00:00.000Z' }),
      ...Array.from({ length: 9 }, (_, index) =>
        sweep({ run: `s${index}`, at: `2026-03-${String(index + 2).padStart(2, '0')}T00:00:00.000Z` }),
      ),
    ];

    const answer = accumulateFlakiness({
      subject: SUBJECT,
      runs,
      examinations: runs.map((examined) => ({ ...examined, unstable: examined.run === 'old' })),
      occurrences: [occurrence({ run: 'old', at: '2026-03-01T00:00:00.000Z' })],
    });

    expect(answer.sweepsSince).toBe(9);
    expect(answer.lastRun).toBe('old');
    expect(describeFlakiness(answer)).toContain('9 sweep(s) have not seen it since');
  });

  it('keeps an absorbed occurrence out of the findings and still counts it', () => {
    // A route that declared it asserts on layout is not lying when its clock
    // ticks: that never gates. It is still recorded, because a rule absorbing
    // something in every run for six months is worth being able to ask about.
    const answer = accumulateFlakiness({
      subject: SUBJECT,
      runs: [sweep({ run: 'a' }), sweep({ run: 'b', at: '2026-03-02T00:00:00.000Z' })],
      occurrences: [
        occurrence({ run: 'a', absorbedBy: 'routes' }),
        occurrence({ run: 'b', at: '2026-03-02T00:00:00.000Z', absorbedBy: 'routes' }),
      ],
    });

    expect([answer.occurrences, answer.absorbedRuns]).toEqual([0, 2]);
    expect(describeFlakiness(answer)).toContain('working as declared');
  });

  it('counts one run once however many components read differently in it', () => {
    const answer = accumulateFlakiness({
      subject: SUBJECT,
      runs: [sweep({ run: 'a' })],
      examinations: [{ ...run({ run: 'a' }), unstable: true }],
      occurrences: [
        occurrence({ run: 'a', component: 'Clock', band: 'content' }),
        occurrence({ run: 'a', component: 'Header', band: 'geometry' }),
      ],
    });

    // One run that disagreed with itself, two things to fix.
    expect(answer.occurrences).toBe(1);
    expect(answer.rate).toBe(1);
    expect(answer.causes.map((cause) => `${cause.component}/${cause.band}`)).toEqual([
      'Clock/content',
      'Header/geometry',
    ]);
  });

  it('ranks causes by how many runs each was seen in', () => {
    const runs = ['a', 'b', 'c'].map((id, index) =>
      sweep({ run: id, at: `2026-03-0${index + 1}T00:00:00.000Z` }),
    );
    const answer = accumulateFlakiness({
      subject: SUBJECT,
      runs,
      occurrences: [
        occurrence({ run: 'a', at: '2026-03-01T00:00:00.000Z', component: 'Rare', band: 'geometry' }),
        occurrence({ run: 'a', at: '2026-03-01T00:00:00.000Z' }),
        occurrence({ run: 'b', at: '2026-03-02T00:00:00.000Z' }),
        occurrence({ run: 'c', at: '2026-03-03T00:00:00.000Z' }),
      ],
    });

    expect(answer.causes[0]).toEqual({ component: 'Clock', band: 'content', runs: 3 });
  });

  it('drops an occurrence whose run the window excluded rather than counting it', () => {
    // A limit can cut the runs and the occurrences apart. An occurrence with no
    // run behind it is a numerator without a denominator, which is a rate above
    // its true value in the alarming direction.
    const answer = accumulateFlakiness({
      subject: SUBJECT,
      runs: [sweep({ run: 'a' })],
      occurrences: [occurrence({ run: 'a' }), occurrence({ run: 'stranded' })],
      omittedOccurrences: 1,
    });

    expect(answer.occurrences).toBe(1);
    expect(answer.omittedOccurrences).toBe(1);
  });

  it('says silence is silence when no sweep has ever run', () => {
    const answer = accumulateFlakiness({ subject: SUBJECT, runs: [run()], occurrences: [] });

    expect(describeFlakiness(answer)).toContain('Stability is unknown');
  });

  it('counts later distinct runs and matches occurrences only within their project and profile', () => {
    const at = '2026-03-02T10:00:00.000Z';
    const answer = accumulateFlakiness({
      subject: SUBJECT,
      runs: [sweep(), sweep({ profile: 'jsdom', at }), run({ project: 'other', swept: true })],
      examinations: [{ ...run(), unstable: true }, { ...run({ profile: 'jsdom', at }), unstable: false }],
      occurrences: [occurrence(), occurrence({ project: 'other' })],
    });
    expect(answer).toMatchObject({ runs: 2, occurrences: 2, sweeps: 1, rate: 1, sweepsSince: 0 });

    const unmatched = accumulateFlakiness({
      subject: SUBJECT,
      runs: [sweep({ project: 'other' }), run()],
      examinations: [{ ...run({ project: 'other' }), unstable: false }],
      occurrences: [occurrence()],
    });
    expect(unmatched).toMatchObject({ runs: 2, occurrences: 1, sweeps: 1, rate: 0 });
    expect(describeFlakiness(unmatched)).toBe(
      'Instability was recorded in 1 run(s). Read differently in 0% of the 1 sweep(s) with recorded outcomes',
    );
  });

  it('counts later clean workflows after every run tied at the last disagreement', () => {
    const a = sweep({ run: 'a' });
    const b = sweep({ run: 'b' });
    const later = { at: '2026-03-02T10:00:00.000Z' };
    const runs = [a, b, sweep({ run: 'c', ...later })];
    const examinations = [
      { ...a, unstable: true },
      { ...b, unstable: true },
      { ...b, ...later, unstable: false },
      { ...runs[2]!, unstable: false },
    ];
    const occurrences = [occurrence({ run: a.run }), occurrence({ run: b.run })];
    for (const ordered of [occurrences, [...occurrences].reverse()]) {
      expect(accumulateFlakiness({ subject: SUBJECT, runs, examinations, occurrences: ordered }))
        .toMatchObject({ sweepsSince: 1, lastRun: 'a' });
    }
  });

  it('does not infer an outcome from a scoped run alone', () => {
    expect(accumulateFlakiness({ subject: SUBJECT, runs: [sweep()], occurrences: [] }))
      .not.toHaveProperty('rate');
  });

  it('refuses rows belonging to another subject', () => {
    expect(() =>
      accumulateFlakiness({
        subject: SUBJECT,
        runs: [run()],
        occurrences: [occurrence({ subject: 'story:other' })],
      }),
    ).toThrow(/mixed slice invents a flake/);
  });
});
