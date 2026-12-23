import { afterEach, describe, expect, it, vi } from 'vitest';
import { lineRuns } from './line-runs.js';

describe('the lines of a list of ranges', () => {
  it('holds every line of a range with no last one', () => {
    const whole = lineRuns([{ start: 1, end: Number.MAX_SAFE_INTEGER }]);

    expect(whole.meet({ start: 90_000, end: 90_000 })).toBe(true);
    expect(whole.outside({ start: 1, end: 90_000 })).toEqual([]);
  });

  it('names the lines of a range around and between them', () => {
    expect(lineRuns([{ start: 8, end: 9 }, { start: 3, end: 4 }]).outside({ start: 1, end: 10 }))
      .toEqual([{ start: 1, end: 2 }, { start: 5, end: 7 }, { start: 10, end: 10 }]);
  });
});

describe('without the addon', () => {
  afterEach(() => {
    vi.doUnmock('../addon.js');
    vi.resetModules();
  });

  const loaded = async (native: () => unknown): Promise<typeof import('./line-runs.js')> => {
    vi.resetModules();
    vi.doMock('../addon.js', () => ({
      native,
      nativeRefusal: () => (native() === undefined ? '@variance-authority/sense-linux-x64-gnu is not installed' : undefined),
    }));
    return import('./line-runs.js');
  };

  it('refuses, naming why the addon did not load or the call it has not', async () => {
    const absent = await loaded(() => undefined);
    expect(() => absent.lineRuns([])).toThrow('comparing lines requires the Sense native addon: @variance-authority/sense-linux-x64-gnu is not installed');

    const old = await loaded(() => ({}));
    expect(() => old.lineRuns([])).toThrow('comparing lines requires the Sense native addon: the loaded addon has no `LineRuns`');
  });
});
