import { describe, expect, it } from 'vitest';
import type { ObservationRecord } from '@variance-authority/report';
import { OperatorError } from '../exit.js';
import { accept, formatAcceptance } from './accept.js';
import { CANDIDATE, observation, recordingStore, reportOf } from './accept.fixture.js';
import { keptRaster } from '@variance-authority/store/keep';

/** What the store is handed for the candidate: the accept keeps it as a lossless WebP first. */
const KEPT = await keptRaster(CANDIDATE);

describe('accept', () => {
  it('promotes the image the run already produced, and reads no renderer', async () => {
    // The rule the command exists for: acceptance re-bases a subject against an
    // image somebody reviewed, never against one produced here and now.
    const { store, puts } = recordingStore();

    const result = await accept({
      report: reportOf([observation({})]),
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async (path) => {
        expect(path).toBe('/repo/out/images/fixture%3Aa.after.png');
        return CANDIDATE;
      },
    });

    expect(result.accepted).toEqual([
      { subject: 'fixture:a', verdict: 'changed', from: 'images/fixture%3Aa.after.png' },
    ]);
    expect(puts).toEqual([[{ subject: 'fixture:a' }, KEPT]]);
  });

  it('refuses a subject the run settled without rendering, rather than re-rendering it', async () => {
    // There is no image because none was needed for the verdict. Producing one
    // now would cross the identity partition the durable mode rests on.
    const { store, puts } = recordingStore();

    const result = await accept({
      report: reportOf([observation({ verdict: 'new', images: undefined })]),
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => {
        throw new Error('accept must not read anything here');
      },
    });

    expect(puts).toHaveLength(0);
    expect(result.refused[0]?.because).toContain('never renders one');
  });

  it('refuses a change that vanished in a clean world, image or no image', async () => {
    // The one refusal that is about the *content* of the candidate. The image is
    // right there and perfectly readable; promoting it writes a render the
    // session poisoned as the thing every later run is measured against, and the
    // subject then compares `unchanged` for as long as the leak survives — the
    // failure baselined along with the pixels.
    const { store, puts } = recordingStore();

    const result = await accept({
      report: reportOf([
        observation({
          alone: { reproduced: false, because: 're-collected alone, it matches its baseline' },
        }),
      ]),
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
    });

    expect(puts).toHaveLength(0);
    expect(result.refused[0]?.because).toContain('would make the leak the baseline');
  });

  it('accepts a change that reproduced alone, because that is a component change', async () => {
    // The other half, and it has to be asserted: a check that only ever refuses
    // is indistinguishable from a broken accept.
    const { store, puts } = recordingStore();

    const result = await accept({
      report: reportOf([
        observation({ alone: { reproduced: true, because: 'the change is still there' } }),
      ]),
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
    });

    expect(result.refused).toHaveLength(0);
    expect(puts).toEqual([[{ subject: 'fixture:a' }, KEPT]]);
  });

  it('re-stamps an unchanged subject under a moved identity on --all, so the move is named once', async () => {
    const { store, puts } = recordingStore();

    const result = await accept({
      report: reportOf([
        observation({
          verdict: 'unchanged',
          changedPixels: 0,
          signals: { identity: 'recipe', moved: ['rasterization e5ed66c6 → 865368fe'] },
        }),
      ]),
      reportDir: '/repo/out',
      store,
      subjects: [],
      all: true,
      read: async () => CANDIDATE,
    });

    expect(result.refused).toHaveLength(0);
    expect(puts).toEqual([[{ subject: 'fixture:a' }, KEPT]]);
    // Its pixels did not move, so nobody approved a change: no approval, no
    // commit-message entry, and the count says what was written instead.
    expect(result.accepted).toEqual([]);
    expect(result.restamped).toBe(1);
    expect(formatAcceptance(result)).toContain('1 unchanged and re-stamped');
  });

  it('writes nothing for an unchanged subject where a pull request keeps what it accepted', async () => {
    const base = recordingStore();
    const kept: unknown[] = [];

    const result = await accept({
      report: reportOf([
        observation({
          verdict: 'unchanged',
          changedPixels: 0,
          signals: { identity: 'recipe', moved: ['rasterization e5ed66c6 → 865368fe'] },
        }),
      ]),
      reportDir: '/repo/out',
      store: base.store,
      pairs: { find: async () => undefined, keep: async (...pair) => void kept.push(pair) },
      subjects: [],
      all: true,
      read: async () => CANDIDATE,
    });

    expect([base.puts, kept]).toEqual([[], []]);
    expect(result).toMatchObject({ accepted: [], restamped: 0, alreadyBaseline: 1 });
  });

  describe('on a pull request that keeps what it accepted', () => {
    const compared = { ...CANDIDATE, documentDigest: 'sha256-compared' as typeof CANDIDATE.documentDigest };
    const acceptOver = async (entry: Parameters<typeof observation>[0], asked: Partial<Parameters<typeof accept>[0]> = {}) => {
      const kept: unknown[] = [];
      const { store } = recordingStore();
      const result = await accept({
        report: reportOf([observation(entry)]),
        reportDir: '/repo/out',
        // What the store holds by now is not what the run compared with.
        store: { ...store, find: async () => ({ raster: CANDIDATE, comparable: true, storedUnder: CANDIDATE.identity }) },
        pairs: { find: async () => undefined, keep: async (...pair) => void kept.push(pair) },
        subjects: ['fixture:a'],
        all: false,
        read: async (path) => (path === '/repo/out/images/a.before.json' ? compared : CANDIDATE),
        ...asked,
      });
      return { kept, result };
    };

    it('keeps the baseline the run compared with, whatever the store holds by now', async () => {
      const { kept } = await acceptOver({ images: { after: 'images/a.after.png', baseline: 'images/a.before.json' } });
      expect(kept).toEqual([[{ subject: 'fixture:a' }, compared, KEPT]]);
    });

    it('keeps no baseline for a new subject, even when the store has one by now', async () => {
      const { kept } = await acceptOver({ verdict: 'new', images: { after: 'images/a.after.png' } });
      expect(kept).toEqual([[{ subject: 'fixture:a' }, undefined, KEPT]]);
    });

    it('refuses a changed subject whose run did not keep the baseline', async () => {
      const { kept, result } = await acceptOver({ images: { after: 'images/a.after.png' } });
      expect(kept).toEqual([]);
      expect(result.refused).toEqual([
        { subject: 'fixture:a', because: expect.stringContaining('did not keep the baseline it compared with') },
      ]);
    });

    it('keeps no decision about a difference a rule absorbed, which nobody was asked about', async () => {
      const ruled = { verdict: 'ignored' as const, images: { after: 'images/a.after.png', baseline: 'images/a.before.json' } };
      const ticked = await acceptOver(ruled, { subjects: [], all: true, includeChanged: true });
      const named = await acceptOver(ruled);

      expect([ticked.kept, named.kept]).toEqual([[], []]);
      expect(formatAcceptance(ticked.result)).toBe('accepted 0 subject(s), 1 settled by a rule');
      expect(named.result.refused).toEqual([{ subject: 'fixture:a', because: expect.stringContaining('a rule absorbed') }]);
    });
  });

  it('re-stamps an unchanged subject whose baseline kept no snapshot, so its nodes are recorded', async () => {
    const { store, puts } = recordingStore();

    const result = await accept({
      report: reportOf([
        observation({ verdict: 'unchanged', changedPixels: 0, signals: { document: 'unchanged', snapshot: 'unrecorded' } }),
      ]),
      reportDir: '/repo/out',
      store,
      subjects: [],
      all: true,
      read: async () => CANDIDATE,
    });

    expect(puts).toEqual([[{ subject: 'fixture:a' }, KEPT]]);
    expect(result.accepted).toEqual([]);
    expect(result.restamped).toBe(1);
    // Not "under this run's identity": nothing about the identity moved.
    expect(formatAcceptance(result)).not.toContain('identity');
  });

  it('refuses a named subject that did not change, instead of silently doing nothing', async () => {
    const { store } = recordingStore();

    const result = await accept({
      report: reportOf([observation({ verdict: 'unchanged', images: undefined })]),
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
    });

    expect(result.refused[0]?.because).toContain('already is the baseline');
  });

  it('keeps an unstable unchanged subject out of the baseline count', async () => {
    const { store } = recordingStore();

    const result = await accept({
      report: reportOf([
        observation({
          verdict: 'unchanged',
          images: undefined,
          unstable: {
            components: [{ name: 'Clock' }],
            bands: ['content'],
            because: 'Clock read differently (content)',
          },
        }),
      ]),
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => CANDIDATE,
    });

    expect(result.alreadyBaseline).toBe(0);
    expect(result.refused[0]?.because).toContain('Clock read differently (content)');
    expect(result.refused[0]?.because).toContain('one of two readings');
  });

  it('counts unchanged subjects under --all rather than omitting them', async () => {
    // "accepted 1" over a 300-subject run reads as though 299 were ignored for
    // some reason nobody stated.
    const { store, puts } = recordingStore();

    const result = await accept({
      report: reportOf([
        observation({}),
        observation({ subject: 'fixture:b', verdict: 'unchanged', images: undefined }),
      ]),
      reportDir: '/repo/out',
      store,
      subjects: [],
      all: true,
      includeChanged: true,
      read: async () => CANDIDATE,
    });

    expect(result.accepted).toHaveLength(1);
    expect(result.alreadyBaseline).toBe(1);
    expect(puts).toHaveLength(1);
  });

  it('refuses a subject the run never observed, quoting why it was not observed', async () => {
    const { store } = recordingStore();

    await expect(
      accept({
        report: reportOf([observation({})]),
        reportDir: '/repo/out',
        store,
        subjects: ['fixture:skipped'],
        all: false,
        read: async () => CANDIDATE,
      }),
    ).rejects.toThrow(/never became ready/);
  });

  it('refuses to guess between "accept nothing" and "accept everything"', async () => {
    const { store } = recordingStore();

    await expect(
      accept({
        report: reportOf([observation({})]),
        reportDir: '/repo/out',
        store,
        subjects: [],
        all: false,
        read: async () => CANDIDATE,
      }),
    ).rejects.toBeInstanceOf(OperatorError);
  });

  it('reports an unreadable candidate as a refusal, never as an acceptance', async () => {
    const { store, puts } = recordingStore();

    const result = await accept({
      report: reportOf([observation({})]),
      reportDir: '/repo/out',
      store,
      subjects: ['fixture:a'],
      all: false,
      read: async () => {
        throw new Error('is not a raster sidecar');
      },
    });

    expect(puts).toHaveLength(0);
    expect(result.accepted).toHaveLength(0);
    expect(result.refused[0]?.because).toContain('is not a raster sidecar');
  });
});

describe('formatAcceptance', () => {
  it('accounts for every subject: accepted, already the baseline, and refused', () => {
    const text = formatAcceptance({
      accepted: [{ subject: 'fixture:a', verdict: 'changed', from: 'images/a.png' }],
      refused: [{ subject: 'fixture:b', because: 'no image' }],
      alreadyBaseline: 7,
      alreadyAccepted: 2,
      ignoredLeft: 0,
      settledByRule: 0,
      restamped: 0,
    });

    expect(text).toContain('accepted 1 subject(s) (0 new, 1 changed), 7 already the baseline, 2 already accepted on this pull request, refused 1');
    expect(text).toContain('[accepted] fixture:a');
    expect(text).toContain('[refused]  fixture:b: no image');
  });
});

describe('accepting a difference shape', () => {
  const region = (fingerprint: string, pixels = 40) => ({
    x: 0,
    y: 0,
    width: 10,
    height: 4,
    pixels,
    cause: false,
    fingerprint,
  });

  const FLAKE = 'v1:2c4f9a1e0b7d3856a91c4e2f8b06d735';
  const OTHER = 'v1:ffffffffffffffffffffffffffffffff';

  async function acceptShape(
    observations: readonly ObservationRecord[],
    shapes: readonly string[],
  ) {
    const { store, puts } = recordingStore();
    const result = await accept({
      report: reportOf(observations),
      reportDir: '/repo/out',
      store,
      subjects: [],
      all: false,
      shapes,
      read: async () => CANDIDATE,
    });
    return { result, puts };
  }

  it('covers every subject the shape reached, in one action', async () => {
    // The bulk path. One change across forty screenshots is one decision, and
    // the shape is what makes "the same change" a fact rather than a hope.
    const { result } = await acceptShape(
      [
        observation({ subject: 'fixture:a', regions: [region(FLAKE)] }),
        observation({ subject: 'fixture:b', regions: [region(FLAKE)] }),
        observation({ subject: 'fixture:c', regions: [region(OTHER)] }),
      ],
      [FLAKE],
    );

    expect(result.accepted.map((entry) => entry.subject)).toEqual(['fixture:a', 'fixture:b']);
  });

  it('leaves a subject where something else also moved, and names it', async () => {
    // The safety property, and the reason a bulk accept is defensible at all.
    // Sweeping this one along would baseline the other change silently — and
    // saying nothing about it would be its own surprise.
    const { result, puts } = await acceptShape(
      [observation({ subject: 'fixture:a', regions: [region(FLAKE), region(OTHER)] })],
      [FLAKE],
    );

    expect(result.accepted).toEqual([]);
    expect(puts).toEqual([]);
    expect(result.refused[0]?.because).toContain('something else also moved');
  });

  it('names a partial subject even when others were accepted', async () => {
    const { result } = await acceptShape(
      [
        observation({ subject: 'fixture:a', regions: [region(FLAKE)] }),
        observation({ subject: 'fixture:b', regions: [region(FLAKE), region(OTHER)] }),
      ],
      [FLAKE],
    );

    expect(result.accepted.map((entry) => entry.subject)).toEqual(['fixture:a']);
    expect(result.refused.map((entry) => entry.subject)).toEqual(['fixture:b']);
  });

  it('leaves a subject whose region list was capped', async () => {
    // A truncated list is not a complete one, so "this shape is the entire
    // change" is unsupported — the regions the run dropped could be anything.
    const { result } = await acceptShape(
      [
        observation({
          subject: 'fixture:a',
          regions: [region(FLAKE)],
          truncated: { regions: 3, pixels: 90 },
        }),
      ],
      [FLAKE],
    );

    expect(result.accepted).toEqual([]);
    expect(result.refused[0]?.because).toContain('did not record every region');
  });

  describe.each([
    ['did not reproduce by itself', { alone: { reproduced: false, because: 'it follows another subject' } }],
    ['read two ways', { unstable: { because: 'two readings disagreed', components: [], bands: [] } }],
    ['has no recorded image', { images: {} }],
  ])('a subject the shape does not settle, whose change %s', (_, refusal) => {
    it.each([
      ['something else also moved', { regions: [region(FLAKE), region(OTHER)] }],
      ['its region list was cut short', { regions: [region(FLAKE)], truncated: { regions: 3, pixels: 90 } }],
    ])('gives the reason accepting it by name gives, when %s', async (__, partial) => {
      const refused = observation({ subject: 'fixture:a', ...partial, ...refusal });
      const { result } = await acceptShape([refused], [FLAKE]);
      const byName = await accept({
        report: reportOf([refused]),
        reportDir: '/repo/out',
        store: recordingStore().store,
        subjects: ['fixture:a'],
        all: false,
        read: async () => CANDIDATE,
      });

      expect(result.refused).toHaveLength(1);
      expect(result.refused).toEqual(byName.refused);
      expect(result.refused[0]?.because).not.toContain('by name');
    });
  });

  it('tells the person to accept by name a subject `accept` would take', async () => {
    const { result } = await acceptShape(
      [observation({ subject: 'fixture:a', regions: [region(FLAKE), region(OTHER)] })],
      [FLAKE],
    );

    expect(result.refused[0]?.because).toContain('accept this subject by name');
  });

  it('refuses the whole command when the shape appears nowhere at all', async () => {
    // "accepted 0 subjects" and "that fingerprint does not appear in this run"
    // are different answers, and only one of them tells the operator to check
    // what they pasted.
    await expect(
      acceptShape([observation({ subject: 'fixture:a', regions: [region(OTHER)] })], [FLAKE]),
    ).rejects.toBeInstanceOf(OperatorError);
  });

  it('takes several shapes at once', async () => {
    const { result } = await acceptShape(
      [
        observation({ subject: 'fixture:a', regions: [region(FLAKE)] }),
        observation({ subject: 'fixture:b', regions: [region(FLAKE), region(OTHER)] }),
      ],
      [FLAKE, OTHER],
    );

    expect(result.accepted.map((entry) => entry.subject)).toEqual(['fixture:a', 'fixture:b']);
  });
});
