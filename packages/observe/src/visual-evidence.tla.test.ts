import { expect } from 'vitest';
import { PNG } from 'pngjs';
import type { Raster } from '@variance-authority/core/format';
import { replays } from '../../../tools/tla-replay.js';
import { observeRasters } from './observe.js';
import cases from './visual-evidence.cases.json' with { type: 'json' };

function raster({ document, red }: { readonly document: string; readonly red: number }): Raster {
  const png = new PNG({ width: 1, height: 1 });
  png.data.set([red, 0, 0, 255]);
  return {
    documentDigest: document,
    identity: {
      renderer: 'playwright-chromium-existing-page', engine: 'chromium@131.0.0', platform: 'darwin/arm64',
      deviceScaleFactor: 1, fonts: [],
    },
    width: 1,
    height: 1,
    bytes: PNG.sync.write(png).toString('base64'),
    missingFonts: [],
  };
}

/** @spec TLA+ ../../../tools/tla-test-plans/evidence/VisualEvidence.tla */
replays('keeps the measured signals separate on $subject', cases, async ({ subject, before, after }) => {
  const { signals, subject: observed, verdict } = await observeRasters(subject, raster(before), raster(after));
  expect(observed).toBe(subject);
  return { signals, verdict };
});
