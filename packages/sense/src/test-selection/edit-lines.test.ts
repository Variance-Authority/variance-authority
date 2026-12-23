import { afterEach, describe, expect, it, vi } from 'vitest';

describe('placing lines without the addon', () => {
  afterEach(() => {
    vi.doUnmock('../addon.js');
    vi.resetModules();
  });

  const loaded = async (native: () => unknown): Promise<typeof import('./edit-lines.js')> => {
    vi.resetModules();
    vi.doMock('../addon.js', () => ({
      native,
      nativeRefusal: () => (native() === undefined ? '@variance-authority/sense-linux-x64-gnu is not installed' : undefined),
    }));
    return import('./edit-lines.js');
  };

  it('refuses, naming why the addon did not load or the call it has not', async () => {
    const absent = await loaded(() => undefined);
    expect(() => absent.editLines([])).toThrow('placing lines through an edit requires the Sense native addon: @variance-authority/sense-linux-x64-gnu is not installed');

    const old = await loaded(() => ({}));
    expect(() => old.editLines([])).toThrow('placing lines through an edit requires the Sense native addon: the loaded addon has no `EditLines`');
  });
});
