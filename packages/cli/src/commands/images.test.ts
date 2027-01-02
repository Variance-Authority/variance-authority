import { describe, expect, it, vi } from 'vitest';
import { decodePortable, pngjsDecoder, type ComparedPixels } from '@variance-authority/png';
import { keepImage } from '@variance-authority/png-sharp';
import type { RenderDocument } from '@variance-authority/core/format';
import type { Found, RasterStore } from '@variance-authority/raster';
import type { Observation } from '@variance-authority/observe';
import type { RunDeps } from './run-context.js';
import { images } from './images.js';
import {
  BLACK,
  IDENTITY,
  WHITE,
  configOf,
  documentFor,
  fakeRenderer,
  rasterFor,
  storeAnswering,
} from './run-fixture.js';

/**
 * Which images a run leaves behind, per verdict.
 *
 * The function had no test of its own, and the thing worth pinning is not that it
 * writes a PNG — it is *which* verdicts get a pair. A subject that ships only its
 * candidate is a subject nobody can review against anything, and the rule for who
 * gets one had drifted: `ignored`, the one verdict that exists to be looked at
 * sceptically, was on the wrong side of it.
 */

const SUBJECT = 'fixture:a';

function candidateFor(document: RenderDocument, bytes: string) {
  return { ...rasterFor(document, IDENTITY), bytes };
}

function baselineOf(document: RenderDocument, bytes: string): Found {
  const raster = candidateFor(document, bytes);
  return { raster, comparable: true, storedUnder: raster.identity };
}

function observationOf(verdict: Observation['verdict'], isolation?: Observation['isolation']): Observation {
  return {
    subject: SUBJECT,
    verdict,
    because: `the fixture says ${verdict}`,
    regions: [],
    rendered: true,
    missingFonts: [],
    ...(isolation === undefined ? {} : { isolation }),
  };
}

/** The candidate in the render cache, the baseline behind `find`, nothing on disk. */
async function writtenFor(
  verdict: Observation['verdict'],
  options: {
    baseline?: boolean;
    ephemeral?: boolean;
    isolation?: Observation['isolation'];
    /** The baseline's bytes as a store keeps them, when not the fixture's PNG. */
    kept?: string;
    /** What the comparison decoded and aligned, handed on. */
    compared?: ComparedPixels;
    /** The run is on a pull request that keeps what it accepted. */
    keepsAccepts?: boolean;
  } = {},
): Promise<{ written: string[]; bytes: Map<string, string>; record: Awaited<ReturnType<typeof images>> }> {
  const document = documentFor(SUBJECT);
  const renderer = fakeRenderer();
  const store: RasterStore = storeAnswering(
    options.baseline === false ? null : baselineOf(document, options.kept ?? BLACK),
  );
  await store.renderCache.put(candidateFor(document, WHITE));

  const written: string[] = [];
  const bytes = new Map<string, string>();
  const deps = {
    store,
    ...(options.keepsAccepts === true ? { accepted: {} } : {}),
    writeArtifact: async (path: string, content: Buffer): Promise<void> => {
      written.push(path);
      bytes.set(path, content.toString('utf8'));
    },
  } as unknown as RunDeps;

  const record = await images(
    SUBJECT,
    observationOf(verdict, options.isolation),
    document,
    renderer,
    configOf(),
    deps,
    options.ephemeral === true ? null : { subject: SUBJECT },
    undefined,
    undefined,
    options.compared,
  );
  return { written, bytes, record };
}

describe('which verdicts get a pair', () => {
  it('names the before by the format the store kept it in', async () => {
    const kept = (await keepImage(Buffer.from(BLACK, 'base64'))).toString('base64');
    const { written, record } = await writtenFor('changed', { kept });
    expect(written).toEqual([
      '/repo/out/images/fixture%3Aa.after.png',
      '/repo/out/images/fixture%3Aa.after.json',
      '/repo/out/images/fixture%3Aa.before.json',
      '/repo/out/images/fixture%3Aa.before.webp',
      '/repo/out/images/fixture%3Aa.diff.png',
    ]);
    expect(record.images).toMatchObject({ before: 'images/fixture%3Aa.before.webp' });
  });

  it('writes a before and a diff for a changed subject', async () => {
    const { written, record } = await writtenFor('changed');
    expect(written).toEqual([
      '/repo/out/images/fixture%3Aa.after.png',
      '/repo/out/images/fixture%3Aa.after.json',
      '/repo/out/images/fixture%3Aa.before.json',
      '/repo/out/images/fixture%3Aa.before.png',
      '/repo/out/images/fixture%3Aa.diff.png',
    ]);
    expect(record.images).toEqual({
      record: 'images/fixture%3Aa.after.json',
      beforeRecord: 'images/fixture%3Aa.before.json',
      before: 'images/fixture%3Aa.before.png',
      after: 'images/fixture%3Aa.after.png',
      diff: 'images/fixture%3Aa.diff.png',
    });
  });

  it('writes the change, cropped, for a subject whose regions were isolated', async () => {
    const { written, record } = await writtenFor('changed', {
      isolation: {
        regions: [{ x: 0, y: 0, width: 4, height: 4, pixels: 16, density: 1 }],
        truncated: 0,
        truncatedPixels: 0,
      },
    });
    expect(written).toContain('/repo/out/images/fixture%3Aa.change.png');
    expect(record.images).toEqual({
      record: 'images/fixture%3Aa.after.json',
      beforeRecord: 'images/fixture%3Aa.before.json',
      before: 'images/fixture%3Aa.before.png',
      after: 'images/fixture%3Aa.after.png',
      diff: 'images/fixture%3Aa.diff.png',
      change: 'images/fixture%3Aa.change.png',
    });
  });

  it('writes them for an ignored subject too, which is the one to be sceptical of', async () => {
    // `ignored` means pixels differed and a mask absorbed all of them. The
    // candidate alone shows the masked region looking exactly as intended — that
    // is what a mask does — so it is the only image that cannot answer whether
    // the mask has grown over a regression.
    const { record } = await writtenFor('ignored');
    expect(record.images).toEqual({
      record: 'images/fixture%3Aa.after.json',
      before: 'images/fixture%3Aa.before.png',
      after: 'images/fixture%3Aa.after.png',
      diff: 'images/fixture%3Aa.diff.png',
    });
  });

  it('keeps the baseline whole where an accept will be judged over it', async () => {
    const { written, bytes, record } = await writtenFor('changed', { keepsAccepts: true });
    expect(written.filter((path) => path.endsWith('.before.json'))).toHaveLength(1);
    expect(JSON.parse(bytes.get('/repo/out/images/fixture%3Aa.before.json') ?? '{}')).toHaveProperty('bytes', BLACK);
    expect(record.images).toMatchObject({
      baseline: 'images/fixture%3Aa.before.json',
      beforeRecord: 'images/fixture%3Aa.before.json',
    });
  });

  it('leaves the before record without its image on a run that keeps no accept', async () => {
    const { bytes, record } = await writtenFor('changed');
    const left = JSON.parse(bytes.get('/repo/out/images/fixture%3Aa.before.json') ?? '{}') as Record<string, unknown>;
    expect(left).toHaveProperty('documentDigest');
    expect(left).not.toHaveProperty('bytes');
    expect(record.images).not.toHaveProperty('baseline');
  });

  it('keeps no whole baseline for an ignored subject, which a pull request has nothing to accept of', async () => {
    const { written, record } = await writtenFor('ignored', { keepsAccepts: true });
    expect(written).toContain('/repo/out/images/fixture%3Aa.before.png');
    expect(written).not.toContain('/repo/out/images/fixture%3Aa.before.json');
    expect(record.images).not.toHaveProperty('baseline');
  });

  it('writes only the candidate when nothing moved', async () => {
    const { record } = await writtenFor('unchanged');
    expect(record.images).toEqual({
      record: 'images/fixture%3Aa.after.json',
      after: 'images/fixture%3Aa.after.png',
    });
  });

  it('writes only the candidate for a subject with no baseline to subtract', async () => {
    const { record } = await writtenFor('changed', { baseline: false });
    expect(record.images).toEqual({
      record: 'images/fixture%3Aa.after.json',
      after: 'images/fixture%3Aa.after.png',
    });
  });

  it('writes only the candidate under ephemeral retention', async () => {
    const { record } = await writtenFor('changed', { ephemeral: true });
    expect(record.images).toEqual({
      record: 'images/fixture%3Aa.after.json',
      after: 'images/fixture%3Aa.after.png',
    });
  });
});

describe('the pixels the comparison already decoded', () => {
  it('draws the diff from them, decoding neither side again', async () => {
    const compared: ComparedPixels = {
      before: await decodePortable(Buffer.from(BLACK, 'base64')),
      after: await decodePortable(Buffer.from(WHITE, 'base64')),
      aligned: null,
    };
    const decode = vi.spyOn(pngjsDecoder, 'decode');
    try {
      const { written } = await writtenFor('changed', { compared });
      expect(written).toContain('/repo/out/images/fixture%3Aa.diff.png');
      expect(decode).not.toHaveBeenCalled();
    } finally {
      decode.mockRestore();
    }
  });
});
