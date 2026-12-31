import { afterEach, describe, expect, it, vi } from 'vitest';

describe('a reading of the recorded texts without the native addon', () => {
  afterEach(() => {
    vi.doUnmock('../addon.js');
    vi.resetModules();
  });

  it.each([
    ['loadSites', 'what a module runs as it loads'],
    ['moduleWrites', 'what a module\'s functions write to it'],
  ] as const)('`%s` refuses, naming the missing call', async (call, what) => {
    vi.resetModules();
    vi.doMock('../addon.js', () => ({ native: () => ({}), nativeRefusal: () => undefined }));
    const readings = await import('./region-effects.js');

    expect(() => readings[call]('.', new Map())).toThrow(`reading ${what} requires the Sense native addon: the loaded addon has no \`${call}\``);
  });
});
