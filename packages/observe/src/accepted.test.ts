import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import type { Raster, RenderIdentity } from '@variance-authority/core/format';
import { againstAccepted, type AcceptedPair } from './accepted.js';
import { observeRasters } from './observe.js';

/** The command replays every order of events; here are the answers a report words and no picture shows. */

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium', engine: 'chromium@131.0.0', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [],
};
const LEVELS = [255, 0, 128];

/** One 16-pixel block per digit, with a white block between them so that none touch. */
function drawn(blocks: string): Raster {
  const png = new PNG({ width: blocks.length * 32, height: 16 });
  for (let at = 0; at < png.width * png.height; at += 1) {
    const x = at % png.width;
    const level = x % 32 < 16 ? LEVELS[Number(blocks[Math.floor(x / 32)])]! : 255;
    png.data.set([level, level, level, 255], at * 4);
  }
  const bytes = PNG.sync.write(png).toString('base64');
  return { documentDigest: blocks, identity: IDENTITY, missingFonts: [], bytes, width: png.width, height: png.height };
}

async function asked(pair: AcceptedPair, before: Raster, after: Raster) {
  const observation = await observeRasters('story:a', before, after);
  return againstAccepted(observation, pair, { before, after });
}

describe('a difference a person accepted earlier', () => {
  const pair = { before: drawn('00'), after: drawn('10') };

  it('is settled, and says a person settled it rather than a rule', async () => {
    const answer = await asked(pair, drawn('00'), drawn('10'));

    expect(answer).toMatchObject({ verdict: 'ignored', regions: [], signals: { accepted: true, document: 'changed' } });
    expect(answer.because).toContain('accepted on this pull request');
  });

  it('stays settled when the baseline moves in a place it does not cover', async () => {
    expect((await asked(pair, drawn('01'), drawn('11'))).verdict).toBe('ignored');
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

  it('never settles a change in accessibility, which no accept is about', async () => {
    const before = drawn('00');
    const after = drawn('10');
    const observation = await observeRasters('story:a', before, after);
    const read = {
      ...observation,
      signals: { document: 'changed' as const, accessibility: { verdict: 'changed' as const } },
    } as typeof observation;

    expect(await againstAccepted(read, pair, { before, after })).toBe(read);
  });

  it('leaves a subject that matches its baseline as it was', async () => {
    expect((await asked(pair, drawn('10'), drawn('10'))).verdict).toBe('unchanged');
  });
});
