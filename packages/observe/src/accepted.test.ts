import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { AccessibilitySnapshot, ComponentHash, Raster, RenderDocument, RenderIdentity } from '@variance-authority/core/format';
import { fingerprintOfMask } from '@variance-authority/core/judge';
import type { Renderer, RasterStore } from '@variance-authority/raster';
import { againstAccepted, type AcceptedPair } from './accepted.js';
import type { Observation } from './observation.js';
import { observeAgainstBaseline, observeRasters, type AgainstBaselineOptions } from './observe.js';

/** The command replays every order of events; here are the answers a report words and no picture shows. */

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium', engine: 'chromium@131.0.0', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [],
};
const DOCUMENT: RenderDocument = {
  documentVersion: 1, subject: { id: 'story:a', kind: 'fixture' }, html: '<i></i>', frame: { html: {}, body: {}, ancestors: [] }, css: [],
  viewport: { width: 64, height: 16, deviceScaleFactor: 1, colorScheme: 'light' }, inherited: {}, fonts: [], diagnostics: [],
};
// From 5 on, the levels step by less than the comparison reports, and the far ends by more.
const LEVELS = [255, 0, 128, 0, 128, 200, 198, 202];

/** One 16-pixel block per digit, 3 and 4 half as wide, `pitch` apart: a white block between them, or none so that they touch. */
function drawn(blocks: string, pitch = 32): Raster {
  const png = new PNG({ width: blocks.length * pitch, height: 16 });
  for (let at = 0; at < png.width * png.height; at += 1) {
    const x = at % png.width;
    const level = x % pitch < ('34'.includes(blocks[Math.floor(x / pitch)]!) ? 8 : 16) ? LEVELS[Number(blocks[Math.floor(x / pitch)])]! : 255;
    png.data.set([level, level, level, 255], at * 4);
  }
  const bytes = PNG.sync.write(png).toString('base64');
  return { documentDigest: blocks, identity: IDENTITY, missingFonts: [], bytes, width: png.width, height: png.height };
}

/** A 96×32 white picture with these 8 px cells black, by column and row. */
function cells(...black: readonly (readonly [number, number])[]): Raster {
  const png = new PNG({ width: 96, height: 32 });
  png.data.fill(255);
  for (const [column, row] of black) {
    for (let y = row * 8; y < row * 8 + 8; y += 1) {
      for (let x = column * 8; x < column * 8 + 8; x += 1) png.data.set([0, 0, 0, 255], (y * 96 + x) * 4);
    }
  }
  return { documentDigest: JSON.stringify(black), identity: IDENTITY, missingFonts: [], bytes: PNG.sync.write(png).toString('base64'), width: 96, height: 32 };
}

/** The run a person's accept is read by: this baseline, or none, against this drawing. */
async function asked(
  pair: AcceptedPair,
  before: Raster | null,
  after: Raster,
  options: Partial<AgainstBaselineOptions> = {},
) {
  return observeAgainstBaseline(DOCUMENT, { subject: 'story:a' }, {
    renderer: { identityFor: () => IDENTITY, render: async () => after } as unknown as Renderer,
    store: {
      find: async () => (before === null ? null : { raster: before, storedUnder: IDENTITY }),
      renderCache: { get: async () => null, put: async () => undefined },
    } as unknown as RasterStore,
    accepted: async () => pair,
    ...options,
  });
}

/** What a browser exposes of a subject with one heading. */
const reading = (name: string): AccessibilitySnapshot => ({
  snapshotVersion: 1, producer: 'playwright-aria@1', engine: 'chromium', roots: [`- heading "${name}"`], digest: `sha256:${name}` as never,
});
const read = (raster: Raster, name: string): Raster => ({ ...raster, accessibility: reading(name) });

/** A subject that paints nothing: its markup, and the hash of the one component in it. */
function unpainted(markup: string, structure: string): Raster {
  const { bytes: _bytes, width: _width, height: _height, ...rest } = drawn('0');
  const component = { component: 'Alert', instances: 1, structure, semantics: 's', text: 't', styles: 'c' } as unknown as ComponentHash;
  return { ...rest, documentDigest: markup, components: [component] };
}

describe('a difference a person accepted earlier', () => {
  const pair = { before: drawn('00'), after: drawn('10') };

  it('is settled, and says a person settled it rather than a rule', async () => {
    const answer = await asked(pair, drawn('00'), drawn('10'));

    expect(answer).toMatchObject({ verdict: 'ignored', signals: { accepted: 'changed', document: 'changed' } });
    expect(answer.because).toContain('accepted on this pull request');
  });

  it('keeps where it was and which components moved, for whoever reads the build', async () => {
    const [before, after] = ['one', 'two'].map((text) => {
      const component = { component: 'Alert', instances: 1, structure: 's', semantics: 's', text, styles: 'c' } as unknown as ComponentHash;
      return { ...drawn(text === 'one' ? '00' : '10'), components: [component] };
    }) as [Raster, Raster];
    const region = { region: { x: 0, y: 0, width: 16, height: 16, pixels: 256 }, component: 'Alert', fingerprint: 'v1:aaa' };
    const shown = { ...(await observeRasters({ id: 'story:a', kind: 'fixture' }, before, after)), regions: [region] } as unknown as Observation;
    const answer = await againstAccepted(shown, { before, after }, { before, after });

    expect(shown).toMatchObject({ verdict: 'changed', moved: [{ component: 'Alert' }], isolation: { regions: [{}] } });
    expect(answer.verdict).toBe('ignored');
    expect(answer).toMatchObject({ moved: shown.moved, isolation: shown.isolation, regions: [region] });
  });

  it('stays settled when the baseline moves in a place it does not cover', async () => {
    expect((await asked(pair, drawn('01'), drawn('11'))).verdict).toBe('ignored');
    // At this grid the two places are one, here and in the report.
    expect((await asked(pair, drawn('01'), drawn('11'), { cell: 64 })).verdict).toBe('changed');
  });

  it('stays settled for the rest when the baseline takes in a part of it', async () => {
    expect((await asked({ before: drawn('00'), after: drawn('11') }, drawn('10'), drawn('11'))).verdict).toBe('ignored');
  });

  it('joins places at the cell size the project compares with', async () => {
    const accepted = { before: cells(), after: cells([1, 1]) };
    const now = [cells([3, 1]), cells([1, 1], [3, 1])] as const;

    expect((await asked(accepted, ...now)).verdict).toBe('ignored');
    expect((await asked(accepted, ...now, { cell: 32 })).verdict).toBe('changed');
  });

  it('is asked about again when the baseline moves at the far end of a place it covers', async () => {
    const place = cells([1, 1], [2, 1], [3, 1]);

    expect((await asked({ before: cells(), after: place }, cells([3, 1]), place)).verdict).toBe('changed');
  });

  it('stays settled when the baseline moves inside a ring it covers, and touches none of it', async () => {
    const ring = [0, 1, 2, 3].flatMap((y) => [0, 1, 2, 3, 4].filter((x) => y % 3 === 0 || x % 4 === 0).map((x) => [x, y] as const));

    expect((await asked({ before: cells(), after: cells(...ring) }, cells([2, 1]), cells(...ring, [2, 1]))).verdict).toBe('ignored');
  });

  it('is asked about again when two small drifts add up to a difference that touches the accepted one', async () => {
    const accepted = { before: drawn('05', 16), after: drawn('15', 16) };

    expect((await asked(accepted, drawn('05', 16), drawn('15', 16))).verdict).toBe('ignored');
    expect((await asked(accepted, drawn('06', 16), drawn('15', 16))).verdict).toBe('ignored');
    expect((await asked(accepted, drawn('06', 16), drawn('17', 16))).verdict).toBe('changed');
  });

  it('judges every place, past the number a report lists', async () => {
    const accepted = { before: cells(), after: cells([1, 1], [4, 1]) };

    expect((await asked(accepted, cells(), cells([1, 1], [4, 1], [8, 1]), { limit: 1 })).verdict).toBe('changed');
  });

  it('stays settled when what moved beside it is a shape the project ignores', async () => {
    const { comparison, isolation } = await observeRasters('story:a', drawn('00'), drawn('03'));
    const blinking = fingerprintOfMask(comparison!.mask, isolation!.regions[0]!);
    const accepted = { before: drawn('00'), after: drawn('13') };

    expect((await asked(accepted, drawn('00'), drawn('14'))).verdict).toBe('changed');
    expect((await asked(accepted, drawn('00'), drawn('14'), { ignoreShapes: { [blinking]: 'caret' } })).verdict).toBe('ignored');
  });

  it.each([
    ['the drawing moved', pair, drawn('00'), drawn('20'), 'the subject is now drawn differently'],
    ['the baseline moved under it', pair, drawn('20'), drawn('10'), 'the baseline has changed since'],
    ['both moved', pair, drawn('20'), drawn('12'), 'the baseline and the drawing have both changed since'],
    ['there was no baseline to accept it over', { after: drawn('10') }, drawn('00'), drawn('10'), 'it had no baseline then'],
  ])('is asked about again when %s, and says so', async (_when, accepted, before, after, why) => {
    const answer = await asked(accepted, before, after);

    expect(answer.verdict).toBe('changed');
    expect(answer.because).toContain(why);
    expect(answer.signals?.accepted).toBeUndefined();
  });

  it('is settled for a subject that still has no baseline, and says it was new', async () => {
    const answer = await asked({ after: drawn('10') }, null, drawn('10'));

    expect(answer).toMatchObject({
      verdict: 'ignored',
      because: 'the subject has no baseline yet, and was accepted on this pull request',
      signals: { accepted: 'new' },
    });
  });

  it('is settled for what is read aloud, while the baseline and the drawing read as they did', async () => {
    const renamed = { before: read(drawn('00'), 'Save'), after: read(drawn('00'), 'Store') };

    const answer = await asked(renamed, read(drawn('00'), 'Save'), drawn('00'), { accessibility: reading('Store') });

    expect(answer).toMatchObject({ verdict: 'ignored', signals: { accepted: 'changed' } });
  });

  it.each([
    ['the drawing', 'Save', 'Keep'],
    ['the baseline', 'Send', 'Store'],
    ['the baseline and the drawing', 'Send', 'Keep'],
  ])('is asked about again when the accessibility tree of %s moved under an unmoved picture', async (where, before, after) => {
    const renamed = { before: read(drawn('00'), 'Save'), after: read(drawn('10'), 'Store') };

    const answer = await asked(renamed, read(drawn('00'), before), drawn('10'), { accessibility: reading(after) });

    expect(answer.verdict).toBe('changed');
    expect(answer.because).toContain(`the accessibility tree of ${where} has changed since`);
  });

  it('is asked about when the picture changes after only what is read aloud was accepted', async () => {
    const heard = { before: read(drawn('00'), 'Save'), after: read(drawn('00'), 'Store') };

    const answer = await asked(heard, heard.before, drawn('10'), { accessibility: reading('Store') });

    expect(answer.verdict).toBe('changed');
    expect(answer.because).toContain('the subject is now drawn differently');
  });

  it('is settled for a subject that paints nothing, while only markup its components leave out moved', async () => {
    const empty = { before: unpainted('<i id="1">', 'one'), after: unpainted('<b>', 'two') };

    expect((await asked(empty, unpainted('<i id="2">', 'one'), unpainted('<b>', 'two'))).verdict).toBe('ignored');
    expect((await asked(empty, unpainted('<u>', 'three'), unpainted('<b>', 'two'))).verdict).toBe('changed');
  });

  it('is asked about again when a place nobody accepted shows, though neither side moved enough to report', async () => {
    const faint = { before: drawn('05'), after: drawn('15') };

    const answer = await asked(faint, drawn('06'), drawn('17'));

    expect(answer.verdict).toBe('changed');
    expect(answer.because).toContain('it now shows a place the accepted difference did not');
  });

  it('is asked about again when an accepted resize drifts too little to report, and its rows no longer line up', async () => {
    // Rows line up only while they are equal, so one grey level turns a picture with a row cut out into another shape of difference.
    const page = (cut: number, drift: number): Raster => {
      const png = new PNG({ width: 16, height: 20 - cut });
      for (let at = 0; at < png.width * png.height; at += 1) {
        const [x, y] = [at % 16, Math.floor(at / 16) + cut];
        const level = (y >= 8 && y < 12 ? 120 : y >= 14 && x < 2 ? 195 : 255) - drift;
        png.data.set([level, level, level, 255], at * 4);
      }
      return { ...drawn('0'), documentDigest: `${cut}/${drift}`, bytes: PNG.sync.write(png).toString('base64'), width: 16, height: png.height };
    };
    const resized = { before: page(0, 0), after: page(1, 0) };

    expect((await asked(resized, page(0, 0), page(1, 0))).verdict).toBe('ignored');
    for (const [before, after] of [[page(0, 0), page(1, 1)], [page(0, 1), page(1, 0)]] as const) {
      const answer = await asked(resized, before, after);
      expect(answer.verdict).toBe('changed');
      expect(answer.because).toContain('it now shows a place the accepted difference did not');
    }
  });

  it('leaves a subject that matches its baseline as it was', async () => {
    expect((await asked(pair, drawn('10'), drawn('10'))).verdict).toBe('unchanged');
  });

  it.each([
    ['unchanged', drawn('10'), 0],
    ['ignored', drawn('00'), 1],
    ['ignored', null, 1],
  ])('is looked for only when there is a difference to answer: %s', async (verdict, baseline, lookups) => {
    const asks: unknown[] = [];
    const observation = await asked(pair, baseline, drawn('10'), {
      accepted: async (...lookup) => {
        asks.push(lookup);
        return baseline === null ? { after: drawn('10') } : pair;
      },
    });

    expect(observation.verdict).toBe(verdict);
    expect(asks).toEqual(Array.from({ length: lookups }, () => [{ subject: 'story:a' }, IDENTITY]));
  });
});
