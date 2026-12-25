import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CaptureArtifact } from '@variance-authority/core';
import { foreignRaster } from '@variance-authority/png';
import type { BaselineKey, RasterStore } from '@variance-authority/raster';
import { createDurableStore } from '@variance-authority/store/durable';
import { keptRaster } from '@variance-authority/store/keep';
import { observeCaptureAgainstBaseline } from './capture.js';

/**
 * Screenshots a phone automation tool took of a native screen, kept as
 * baselines and compared, with no document and no renderer anywhere.
 *
 * The painter is whatever the producer states about the phone. The key's
 * project is the device, so each phone holds an image of its own.
 */

interface Phone {
  readonly project: string;
  readonly painter: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

const PIXEL: Phone = { project: 'pixel-7', painter: 'pixel-7/android-14/com.shop@portrait', width: 103, height: 200, scale: 2.625 };
const IPHONE: Phone = { project: 'iphone-15', painter: 'iphone-15/ios-17.4/com.shop@portrait', width: 98, height: 213, scale: 3 };

let directory = '';
let store: RasterStore;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), 'variance-phone-screenshots-'));
  store = createDurableStore(join(directory, 'baselines'), {
    cacheRoot: join(directory, 'cache'),
    path: '{project}/{title}/{name}',
  });
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

/** A screen with one button, `button` pixels tall. */
function screenshot({ width, height }: Phone, button = 20): Buffer {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const inside = x > 10 && x < width - 10 && y > 50 && y <= 50 + button;
      image.data.set(inside ? [26, 86, 219, 255] : [245, 245, 245, 255], (y * width + x) * 4);
    }
  }
  return PNG.sync.write(image);
}

const keyOf = ({ project }: Phone): BaselineKey => ({ subject: 'checkout--pay', title: 'checkout', name: 'pay', project });

const accept = async (phone: Phone): Promise<void> =>
  store.put(keyOf(phone), await keptRaster(foreignRaster(screenshot(phone), phone)));

async function observe(phone: Phone, button?: number) {
  const artifact: CaptureArtifact = {
    artifactVersion: 1,
    subject: { id: 'checkout--pay' },
    material: { kind: 'raster', raster: foreignRaster(screenshot(phone, button), phone) },
  };
  return observeCaptureAgainstBaseline(artifact, keyOf(phone), { store });
}

describe('screenshots of a native screen', () => {
  it('are new, then unchanged once accepted, then changed when the screen is', async () => {
    expect((await observe(PIXEL)).verdict).toBe('new');
    await accept(PIXEL);

    expect((await observe(PIXEL)).verdict).toBe('unchanged');

    const regressed = await observe(PIXEL, 40);
    expect(regressed.verdict).toBe('changed');
    expect(regressed.signals.identity).toBeUndefined();
  });

  it('are kept apart by phone: one phone`s baseline does not answer for another', async () => {
    await accept(PIXEL);
    expect((await observe(IPHONE)).verdict).toBe('new');

    await accept(IPHONE);
    expect((await observe(IPHONE)).verdict).toBe('unchanged');
    expect((await observe(PIXEL)).verdict).toBe('unchanged');
  });

  it('name the system that was upgraded, whether or not the screen changed with it', async () => {
    await accept(PIXEL);
    const upgraded = { ...PIXEL, painter: 'pixel-7/android-15/com.shop@portrait' };

    const same = await observe(upgraded);
    expect(same).toMatchObject({ verdict: 'unchanged', signals: { identity: 'machine' } });
    expect(JSON.stringify(same.signals.moved)).toContain('android-15');

    const moved = await observe(upgraded, 40);
    expect(moved).toMatchObject({ verdict: 'changed', signals: { identity: 'machine' } });
  });

  it.each([
    ['turned on its side', { ...PIXEL, painter: 'pixel-7/android-14/com.shop@landscape', width: 200, height: 103 }, 'landscape'],
    ['at another density', { ...PIXEL, width: 78, height: 152, scale: 2 }, '2x'],
  ])('are never matched to an image of the phone %s, and the change says so', async (_, phone, named) => {
    await accept(PIXEL);

    const observation = await observe(phone);
    expect(observation).toMatchObject({ verdict: 'changed', signals: { identity: 'machine' } });
    expect(observation.comparison?.dimensionsChanged).toBe(true);
    expect(observation.because).toContain(named);
  });
});
