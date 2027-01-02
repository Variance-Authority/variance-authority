import { describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { decoderFor } from './resources.js';
import { collectorOf, configOf, documentFor, painter, storeAnswering, whiteBaselineOf } from './run-fixture.js';

/**
 * A run configured for the sharp decoder that cannot load sharp says what to
 * do about it, as `@variance-authority/png-sharp/load-failure` reads it from the
 * installed packages, and a run that left the choice to the machine falls back,
 * for the pictures it writes as for the images it reads.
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

describe('the pictures of a changed subject', () => {
  const document = documentFor('fixture:a', '<div data-va-path="0" data-paint="dark">x</div>');
  const files = ['diff', 'change'].map((name) => `/repo/out/images/fixture%3Aa.${name}.png`);

  /** What a run on fresh modules writes for a page that went from white to black. */
  async function written() {
    vi.resetModules();
    const { runWith } = await import('./run-fixture.js');
    const collector = collectorOf({ subjects: [{ subject: { id: 'fixture:a', kind: 'fixture' } }], notObserved: [], warnings: [] }, () => ({ ok: true, document }));
    const run = await runWith(configOf(), collector, storeAnswering(whiteBaselineOf(documentFor('fixture:a'))), { renderer: painter() });
    return files.map((file) => run.written.artifacts.get(file)!);
  }

  it('are written by sharp where it loads and by pngjs where it does not, with the same pixels', async () => {
    const portable = await written();
    vi.doUnmock('@variance-authority/png-sharp');
    const fast = await written();
    const { pngjsDecoder } = await import('@variance-authority/png');
    const { sharpDecoder } = await import('@variance-authority/png-sharp');

    for (const index of files.keys()) {
      const [one, other] = [await pngjsDecoder.decode(portable[index]!), await pngjsDecoder.decode(fast[index]!)];
      expect({ width: one.width, height: one.height }).toEqual({ width: other.width, height: other.height });
      expect(Buffer.from(one.data).equals(Buffer.from(other.data))).toBe(true);
      expect(portable[index]!.equals(await pngjsDecoder.encode(one))).toBe(true);
      expect(fast[index]!.equals(await sharpDecoder.encode(other))).toBe(true);
    }
  });
});
