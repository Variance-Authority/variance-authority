import { afterEach, describe, expect, it, vi } from 'vitest';

describe('without the addon', () => {
  afterEach(() => {
    vi.doUnmock('../addon.js');
    vi.resetModules();
  });

  const loaded = async (native: () => unknown): Promise<typeof import('./region-layout.js')> => {
    vi.resetModules();
    vi.doMock('../addon.js', () => ({
      native,
      nativeRefusal: () => (native() === undefined ? '@variance-authority/sense-linux-x64-gnu is not installed' : undefined),
    }));
    return import('./region-layout.js');
  };

  it('refuses, naming why the addon did not load or the call it has not', async () => {
    const absent = await loaded(() => undefined);
    expect(() => absent.regionLayout([])).toThrow('placing a line in its regions requires the Sense native addon: @variance-authority/sense-linux-x64-gnu is not installed');

    const old = await loaded(() => ({}));
    expect(() => old.regionLayout([])).toThrow('placing a line in its regions requires the Sense native addon: the loaded addon has no `RegionLayout`');
  });
});
