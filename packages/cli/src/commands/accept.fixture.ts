import type { Raster, RenderIdentity } from '@variance-authority/core/format';
import { createEphemeralStore, type BaselineKey, type RasterStore } from '@variance-authority/raster';
import type { CliObservationRecord, CliRunReport } from './run-report.js';

export const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@131',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: [],
};

export const CANDIDATE: Raster = {
  documentDigest: 'sha256-candidate' as Raster['documentDigest'],
  identity: IDENTITY,
  width: 100,
  height: 40,
  // A one-pixel PNG: an accept keeps a WebP of it, so the bytes must be an image.
  bytes: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWP4z8DwHwAFAAH/e+m+7wAAAABJRU5ErkJggg==',
  missingFonts: [],
};

export function observation(overrides: Partial<CliObservationRecord>): CliObservationRecord {
  return {
    subject: 'fixture:a',
    verdict: 'changed',
    because: '86 pixel(s) differ',
    changedPixels: 86,
    regions: [],
    images: { after: 'images/fixture%3Aa.after.png' },
    ...overrides,
  };
}

export function reportOf(observations: readonly CliObservationRecord[]): CliRunReport {
  return {
    runVersion: 1,
    at: '2026-08-01T00:00:00.000Z',
    identity: IDENTITY,
    retention: 'durable',
    observations,
    notObserved: [
      { subject: 'fixture:skipped', kind: 'failed', because: 'the story never became ready' },
    ],
  };
}

/** An ephemeral store that records what was promoted, since it keeps nothing itself. */
export function recordingStore(): { store: RasterStore; puts: [BaselineKey, Raster][] } {
  const puts: [BaselineKey, Raster][] = [];
  return {
    puts,
    store: {
      ...createEphemeralStore(),
      retention: 'durable',
      async put(key, raster) {
        puts.push([key, raster]);
      },
    },
  };
}
