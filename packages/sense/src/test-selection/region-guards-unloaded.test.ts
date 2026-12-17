// compass: variance-authority.reach
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('what is read of a module, without the native addon', () => {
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
    return import('./region-effects.js');
  };

  it('refuses to read them, naming why the addon did not load', async () => {
    const { regionGuards } = await loaded(() => undefined);

    expect(() => regionGuards('.', new Map()))
      .toThrow('reading a function\'s guards requires the Sense native addon: @variance-authority/sense-linux-x64-gnu is not installed');
  });

  it('refuses to read them with an addon that has no guard reader, naming the missing call', async () => {
    const { regionGuards } = await loaded(() => ({}));

    expect(() => regionGuards('.', new Map()))
      .toThrow('reading a function\'s guards requires the Sense native addon: the loaded addon has no `regionGuards`');
  });

  it('refuses to read what a comment leaves out, naming why the addon did not load', async () => {
    const { leftOutOf } = await loaded(() => undefined);

    expect(() => leftOutOf('// variance-disable\n', 'scan.ts'))
      .toThrow('reading what a comment leaves out requires the Sense native addon: @variance-authority/sense-linux-x64-gnu is not installed');
  });
});
