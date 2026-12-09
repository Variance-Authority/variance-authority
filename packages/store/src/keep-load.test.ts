import { describe, expect, it, vi } from 'vitest';
import { keptRaster } from './keep.js';

/**
 * An accept that cannot load sharp says why sharp did not load and what to do
 * about it, as `@variance-authority/png-sharp/load-failure` reads it from the
 * installed packages, rather than sharp's generic install advice.
 */

vi.mock('@variance-authority/png-sharp', () => {
  throw new Error('sharp did not load');
});
vi.mock('@variance-authority/png-sharp/load-failure', () => ({
  sharpLoadAdvice: () => 'Keep one sharp version in the tree',
}));

describe('keptRaster, when sharp does not load', () => {
  it('names the advice read from the installed packages', async () => {
    await expect(keptRaster({ bytes: 'AAAA' })).rejects.toThrow(
      /did not load on this machine: .*\. Keep one sharp version in the tree, or accept on a machine that has it\.$/s,
    );
  });

  it("keeps sharp's error when png-sharp itself is missing, so its advice cannot load either", async () => {
    vi.resetModules();
    vi.doMock('@variance-authority/png-sharp/load-failure', () => {
      throw new Error('Cannot find module @variance-authority/png-sharp/load-failure');
    });
    const { keptRaster: fresh } = await import('./keep.js');
    await expect(fresh({ bytes: 'AAAA' })).rejects.toThrow(
      /did not load on this machine: .*\. Install @variance-authority\/png-sharp, which this package depends on, or accept on a machine that has it\.$/s,
    );
  });
});
