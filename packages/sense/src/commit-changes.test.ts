import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the commits of a range, without the native addon', () => {
  afterEach(() => {
    vi.doUnmock('./addon.js');
    vi.resetModules();
  });

  const loaded = async (native: () => object | undefined) => {
    vi.resetModules();
    vi.doMock('./addon.js', () => ({
      native,
      nativeRefusal: () => (native() === undefined ? '@variance-authority/sense-linux-x64-gnu is not installed' : undefined),
    }));
    return import('./commit-changes.js');
  };

  it('refuses to list the commits, naming why the addon did not load', async () => {
    const { firstParentChangesBetween } = await loaded(() => undefined);

    expect(() => firstParentChangesBetween('/checkout', 'main', 'HEAD'))
      .toThrow('reading the commits of a range requires the Sense native addon: @variance-authority/sense-linux-x64-gnu is not installed');
  });

  it('refuses to say which commits changed a file with an addon that cannot, naming the missing call', async () => {
    const { commitsTouching } = await loaded(() => ({}));

    expect(() => commitsTouching('/checkout', 'main', 'HEAD', ['src/one.ts']))
      .toThrow('the commits that changed a file require the Sense native addon: the loaded addon has no `commitsTouching`');
  });
});
