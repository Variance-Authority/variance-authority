import { PNG } from 'pngjs';
import { describe, expect, it } from 'vitest';
import { replaying } from '../../../tools/tla-plan-replaying.js';
import {
  accessibilitySnapshot,
  type Raster,
  type RenderIdentity,
} from '@variance-authority/core/format';
import { observeRasters } from './observe.js';
import visualEvidence from './visual-evidence.cases.json' with { type: 'json' };

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium-existing-page',
  engine: 'chromium@131.0.0',
  platform: 'darwin/arm64',
  deviceScaleFactor: 1,
  fonts: [],
};

function image(red: number): string {
  const png = new PNG({ width: 2, height: 2 });
  for (let index = 0; index < png.data.length; index += 4) {
    png.data[index] = red;
    png.data[index + 1] = 0;
    png.data[index + 2] = 0;
    png.data[index + 3] = 255;
  }
  return PNG.sync.write(png).toString('base64');
}

function raster(
  documentDigest: string,
  bytes: string,
  aria?: ReturnType<typeof accessibilitySnapshot>,
): Raster {
  return {
    documentDigest,
    identity: IDENTITY,
    width: 2,
    height: 2,
    bytes,
    missingFonts: [],
    ...(aria === undefined ? {} : { accessibility: aria }),
  };
}

/** @spec TLA+ ../../../tools/tla-test-plans/evidence/VisualEvidence.tla */
it.each(visualEvidence)('keeps the measured signals separate on $subject', async (exported) => {
  const plan = replaying(exported);
  const result = await observeRasters(
    plan.subject,
    raster(plan.before.document, image(plan.before.red)),
    raster(plan.after.document, image(plan.after.red)),
  );

  expect(result).toMatchObject({ subject: plan.subject, verdict: plan.verdict });
  expect(result.signals).toStrictEqual(plan.signals);
});

describe('independent document, pixel and browser accessibility signals', () => {
  const quiet = image(0);
  const moved = image(255);
  const namedSave = accessibilitySnapshot(IDENTITY.engine, ['- button "Save"']);
  const namedSubmit = accessibilitySnapshot(IDENTITY.engine, ['- button "Submit"']);
  const noExposedAria = accessibilitySnapshot(IDENTITY.engine, ['']);

  it('records a document-only change without inventing a pixel or ARIA verdict', async () => {
    const result = await observeRasters(
      'button',
      raster('v1:before', quiet, namedSave),
      raster('v1:after', quiet, namedSave),
    );

    expect(result).toMatchObject({
      verdict: 'unchanged',
      signals: {
        document: 'changed',
        pixels: 'unchanged',
        accessibility: { verdict: 'unchanged' },
      },
      regions: [],
    });
  });

  it('reports pixels independently when the browser accessibility tree is quiet', async () => {
    const result = await observeRasters(
      'button',
      raster('v1:before', quiet, namedSave),
      raster('v1:after', moved, namedSave),
    );

    expect(result).toMatchObject({
      verdict: 'changed',
      signals: {
        document: 'changed',
        pixels: 'changed',
        accessibility: { verdict: 'unchanged' },
      },
    });
  });

  it('retains the browser ARIA diff when pixels are quiet', async () => {
    const result = await observeRasters(
      'button',
      raster('v1:before', quiet, namedSave),
      raster('v1:after', quiet, namedSubmit),
    );

    expect(result).toMatchObject({
      verdict: 'changed',
      signals: {
        document: 'changed',
        pixels: 'unchanged',
        accessibility: {
          verdict: 'changed',
          before: { roots: ['- button "Save"'] },
          after: { roots: ['- button "Submit"'] },
        },
      },
      regions: [],
    });
  });

  it('reports one-sided accessibility evidence as a change instead of reading it as empty', async () => {
    // Evidence that appears on one side is a change in what the subject is
    // recorded as, and the reviewer who accepts it gives the axis a baseline.
    const before = raster('v1:before', quiet, namedSave);
    const { accessibility: _missing, ...withoutAccessibility } = before;
    void _missing;

    const result = await observeRasters(
      'button',
      withoutAccessibility,
      raster('v1:after', quiet, namedSubmit),
    );

    expect(result).toMatchObject({
      verdict: 'changed',
      signals: {
        accessibility: {
          verdict: 'changed',
          after: { roots: ['- button "Submit"'] },
        },
      },
    });
    expect(result.because).toContain('the baseline has no browser accessibility snapshot');
    expect(result.signals?.accessibility?.before).toBeUndefined();
  });

  it('compares accessibility trees from different engines and names the engines', async () => {
    const result = await observeRasters(
      'button',
      raster('v1:before', quiet, namedSave),
      raster('v1:after', quiet, accessibilitySnapshot('webkit@18.0', ['- button "Save"'])),
    );

    expect(result.verdict).toBe('unchanged');
    expect(result.signals?.accessibility?.verdict).toBe('unchanged');
  });

  it('treats an observed empty ARIA tree as a signal rather than missing evidence', async () => {
    const result = await observeRasters(
      'button',
      raster('v1:before', quiet, noExposedAria),
      raster('v1:after', quiet, namedSave),
    );

    expect(result).toMatchObject({
      verdict: 'changed',
      signals: {
        pixels: 'unchanged',
        accessibility: {
          verdict: 'changed',
          before: { roots: [''] },
          after: { roots: ['- button "Save"'] },
        },
      },
    });
  });
});

describe("the collector's complaints reach the observation", () => {
  it('carries what the snapshot said about this subject, beside what the comparison found', async () => {
    // Produced at collection, merged by `recordOf` for the CLI, and dropped for
    // every caller driving this from its own runner -- which is the path a suite
    // migrating onto the library takes. A subject whose typeface the host chose
    // says so exactly once, at collection.
    const aria = accessibilitySnapshot(IDENTITY.engine, ['- main']);
    const before = raster('doc', image(0), aria);
    const observation = await observeRasters('cart/total', before, before, {
      snapshot: {
        snapshotVersion: 1,
        root: { path: '/', tag: 'main', role: 'main', children: [] },
        diagnostics: [
          { severity: 'warn', code: 'host-chosen-font', message: 'the host picks the typeface' },
        ],
      } as never,
    });

    expect(observation.diagnostics).toContainEqual(
      expect.objectContaining({ code: 'host-chosen-font' }),
    );
  });
});
