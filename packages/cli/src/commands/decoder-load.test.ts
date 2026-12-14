import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { decoderFor } from './resources.js';

/**
 * A run configured for the sharp decoder that cannot load sharp says what to
 * do about it, as `@variance-authority/png-sharp/load-failure` reads it from the
 * installed packages, and a run that left the choice to the machine falls back.
 */

vi.mock('@variance-authority/png-sharp', () => {
  throw new Error('sharp did not load');
});
vi.mock('@variance-authority/png-sharp/load-failure', () => ({
  sharpLoadAdvice: () => 'Keep one sharp version in the tree',
}));

describe('decoderFor, when sharp does not load', () => {
  it('names the advice read from the installed packages when the config asks for sharp', async () => {
    await expect(decoderFor({ decoder: 'sharp' } as Config)).rejects.toThrow(
      /could not be loaded: .*\. Keep one sharp version in the tree, or remove the key to fall back to pngjs automatically\.$/s,
    );
  });

  it('falls back to pngjs when the config leaves the decoder to the machine', async () => {
    await expect(decoderFor({} as Config)).resolves.toBeUndefined();
  });

  it("keeps sharp's error when png-sharp itself is missing, so its advice cannot load either", async () => {
    vi.resetModules();
    vi.doMock('@variance-authority/png-sharp/load-failure', () => {
      throw new Error('Cannot find module @variance-authority/png-sharp/load-failure');
    });
    const { decoderFor: fresh } = await import('./resources.js');
    await expect(fresh({ decoder: 'sharp' } as Config)).rejects.toThrow(
      /could not be loaded: .*\. Install @variance-authority\/png-sharp, which this package depends on, or remove the key/s,
    );
  });
});
