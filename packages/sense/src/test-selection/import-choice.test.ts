import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the choice of tests by imports, without the native addon', () => {
  afterEach(() => {
    vi.doUnmock('../addon.js');
    vi.resetModules();
  });

  const loaded = async (native: () => object | undefined) => {
    vi.resetModules();
    vi.doMock('../addon.js', () => ({
      native,
      nativeRefusal: () => (native() === undefined ? '@variance-authority/sense-linux-x64-gnu is not installed' : undefined),
    }));
    return import('./import-choice.js');
  };

  it('refuses to choose, naming why the addon did not load', async () => {
    const { unrecordedByImports } = await loaded(() => undefined);

    expect(() => unrecordedByImports([], [], []))
      .toThrow('choosing tests by imports requires the Sense native addon: @variance-authority/sense-linux-x64-gnu is not installed');
  });

  it('refuses to choose with an addon that has no such choice, naming the missing call', async () => {
    const { unrecordedByImports } = await loaded(() => ({}));

    expect(() => unrecordedByImports([], [], []))
      .toThrow('choosing tests by imports requires the Sense native addon: the loaded addon has no `unrecordedByImports`');
  });
});
