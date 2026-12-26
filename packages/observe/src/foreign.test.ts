import { describe, expect, it } from 'vitest';
import { foreignRaster } from '@variance-authority/png';
import { observeRasters } from './observe.js';
import { screenshot } from './__fixtures__/screenshot.js';

/**
 * *Existing raster library input* — the gate row, run.
 *
 * [`docs/gates.md`](../../../docs/gates.md) scores this **yes** against Argos on
 * the strength of `observeRasters` and a raster `CaptureArtifact`, and
 * [`docs/compare-visual-review.md`](../../../docs/compare-visual-review.md) sells it as the library
 * seam that replaces a CLI upload. Neither `observeRasters` nor
 * `@variance-authority/png`'s foreign-image constructor had a caller of any
 * kind, so the row was scored off a signature.
 *
 * These are two PNGs from a painter this process never ran, compared under a
 * name the operator chose. Nothing here renders, and nothing here needs a
 * browser — which is the whole claim.
 */

const IOS = { painter: 'ios-simulator-17.4' } as const;
const PLAIN = screenshot(() => [240, 240, 240]);

describe('two images from a painter this process never ran', () => {
  it('reports unchanged when the bytes match', async () => {
    const observation = await observeRasters(
      'ios:checkout',
      foreignRaster(PLAIN, IOS),
      foreignRaster(screenshot(() => [240, 240, 240]), IOS),
    );

    expect(observation.verdict).toBe('unchanged');
  });

  it('reports a change when pixels move, without a document between them', async () => {
    const observation = await observeRasters(
      'ios:checkout',
      foreignRaster(PLAIN, IOS),
      foreignRaster(screenshot((x) => (x < 20 ? [240, 240, 240] : [10, 10, 10])), IOS),
    );

    // One declared painter, two images, and the only thing that moved is the
    // pixels, so the change carries no identity cause.
    expect(observation.verdict).toBe('changed');
    const changed = Object.values(observation.comparison?.changed ?? {});
    expect(changed.length).toBeGreaterThan(0);
    expect(Math.max(...changed)).toBeGreaterThan(0);
  });

  it('compares two painters and names them as the cause', async () => {
    // A run against images from another tool is compared like any other pair:
    // the painter that moved is why, and the pixels say whether anything did.
    const observation = await observeRasters(
      'ios:checkout',
      foreignRaster(PLAIN, IOS),
      foreignRaster(screenshot((x) => (x < 20 ? [240, 240, 240] : [10, 10, 10])), {
        painter: 'figma-export',
      }),
    );

    expect(observation.verdict).toBe('changed');
    expect(observation.signals).toMatchObject({ identity: 'machine' });
    // A declared painter is its renderer, engine and platform at once, so the
    // three fields name one pair of painters, once.
    expect(observation.because).toContain(
      'renderer, engine, platform declared:ios-simulator-17.4 → declared:figma-export',
    );
  });

  it.each([
    ['turned on its side', { painter: 'pixel-7/android-14@landscape', scale: 2.625 }, { width: 200, height: 103 }, 'landscape'],
    ['set to another density', { painter: 'pixel-7/android-14@portrait', scale: 2 }, { width: 78, height: 152 }, '2x'],
  ])('reports a phone %s as changed, and says so', async (_, phone, size, named) => {
    const observation = await observeRasters(
      'android:checkout',
      foreignRaster(screenshot(() => [240, 240, 240], { width: 103, height: 200 }), {
        painter: 'pixel-7/android-14@portrait',
        scale: 2.625,
      }),
      foreignRaster(screenshot(() => [240, 240, 240], size), phone),
    );

    expect(observation).toMatchObject({ verdict: 'changed', signals: { identity: 'machine' } });
    expect(observation.comparison?.dimensionsChanged).toBe(true);
    expect(observation.because).toContain(named);
  });

  it('names a recipe difference between two handed-in images without a command that has nothing to adopt', async () => {
    const before = foreignRaster(PLAIN, IOS);
    const after = foreignRaster(PLAIN, IOS);
    const observation = await observeRasters(
      'ios:checkout',
      { ...before, identity: { ...before.identity, rasterization: 'v1:8040e1a2e35d148b301ebd30e5ed66c6' } },
      { ...after, identity: { ...after.identity, rasterization: 'v1:54323cded938fde38b41cdd3865368fe' } },
    );

    expect(observation.verdict).toBe('unchanged');
    expect(observation.signals).toMatchObject({ identity: 'recipe' });
    expect(observation.because).toContain('rasterization e5ed66c6 → 865368fe');
    expect(observation.because).not.toContain('accept');
  });

  it('names no component, because an image carries none', async () => {
    // The seam's ceiling, asserted so it cannot quietly grow one: pixels in,
    // pixels out. Provenance, bands and causes need a document.
    const observation = await observeRasters(
      'ios:checkout',
      foreignRaster(PLAIN, IOS),
      foreignRaster(screenshot((x) => (x < 20 ? [240, 240, 240] : [10, 10, 10])), IOS),
    );

    expect(observation.regions ?? []).toEqual([]);
  });
});
