import { afterEach, describe, expect, it, vi } from 'vitest';

describe('the failures of a recorded run, without the native addon', () => {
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
    return import('./recorded-failures.js');
  };

  it('refuses to read a record, naming why the addon did not load', async () => {
    const { recordedFailures } = await loaded(() => undefined);

    await expect(recordedFailures('coverage.bin')).rejects
      .toThrow('reading a record\'s failures requires the Sense native addon: @variance-authority/sense-linux-x64-gnu is not installed');
  });

  it('refuses to read a record with an addon that has no reader, naming the missing call', async () => {
    const { recordedFailures } = await loaded(() => ({}));

    await expect(recordedFailures('coverage.bin')).rejects
      .toThrow('reading a record\'s failures requires the Sense native addon: the loaded addon has no `recordedFailuresOf`');
  });
});
