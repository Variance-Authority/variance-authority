import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, type TestInfo } from '@playwright/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { playwrightStanding } from './preconditions.js';

// What a call is placed on is decided by what `test.info()` says when it is
// made, so `test.info` is the seam: a worker's `TestInfo` cut to what is read.

const infoWith = (hookType: unknown): TestInfo =>
  ({
    titlePath: ['checkout.spec.ts', 'mocked', 'pays'],
    project: { name: '' },
    file: '/repo/tests/checkout.spec.ts',
    testId: 't1',
    _currentHookType: hookType,
  }) as unknown as TestInfo;

const standingUnder = (hookType: unknown) => {
  vi.spyOn(test, 'info').mockReturnValue(infoWith(hookType));
  return playwrightStanding(() => 'tests/checkout.spec.ts')();
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('playwrightStanding', () => {
  it('places a call in the body on its case, and one in afterEach after it', () => {
    expect(standingUnder(() => undefined)).toEqual({ at: 'case', key: 'tests/checkout.spec.ts\u0000t1' });
    expect(standingUnder(() => 'afterEach')).toEqual({ at: 'after' });
  });

  // Where a beforeEach call lands, and at which describe's level, is pinned by a
  // real run in `preconditions.chromium.test.ts`: the describe is read from the
  // worker's suite tree, which no cut-down `TestInfo` carries.
  it('places a call in a beforeEach whose describe was never read on no case', () => {
    expect(standingUnder(() => 'beforeEach')).toMatchObject({ at: 'outside', because: expect.stringMatching(/describe/) });
  });

  it('places a call in a beforeAll or an afterAll on no case', () => {
    expect(standingUnder(() => 'beforeAll')).toMatchObject({ at: 'outside', because: expect.stringMatching(/beforeAll/) });
    expect(standingUnder(() => 'afterAll')).toMatchObject({ at: 'outside', because: expect.stringMatching(/afterAll/) });
  });

  it('guesses no body where the worker does not say which hook is running', () => {
    expect(standingUnder(undefined)).toMatchObject({ at: 'outside' });
    expect(standingUnder('beforeEach')).toMatchObject({ at: 'outside' });
  });

  it('places a call outside a running test on no case', () => {
    vi.spyOn(test, 'info').mockImplementation(() => {
      throw new Error('test.info() can only be called while test is running');
    });
    expect(playwrightStanding(() => 'tests/checkout.spec.ts')()).toMatchObject({ at: 'outside' });
  });
});

// The installed loader, given the config a first load needs, caches the
// fixture's suite tree as the worker's own load does before its first test.
const flags = fileURLToPath(new URL('../test/fixtures/preconditions/tests/flags.spec.ts', import.meta.url));
interface Loaded {
  title: string;
  _type: string;
  _hooks: { type: string; location: object }[];
  _entries: Loaded[];
  _use: object[];
}
const loaded = async (): Promise<Loaded> => {
  const playwright = createRequire(createRequire(import.meta.url).resolve('@playwright/test'));
  const { testLoader } = playwright('playwright/lib/common') as {
    testLoader: { loadTestFile: (file: string, config: object) => Promise<Loaded> };
  };
  return await testLoader.loadTestFile(flags, { config: { rootDir: dirname(flags), tags: [] } });
};
// Its first load compiles with Babel, which it loads only then: on a cold CI runner
// that took five seconds, so it is paid here, as the file is imported, and
// every case after finds the tree cached.
const layersOf = (suite: Loaded): { fixtures: object; location: object }[] => {
  const first = suite._entries[0]!;
  return '_entries' in first ? layersOf(first) : (first as unknown as { _testType: { fixtures: ReturnType<typeof layersOf> } })._testType.fixtures;
};
// Where the file extends its `test` with our fixtures, which Playwright says of each as it runs.
const { location } = layersOf(await loaded()).find(({ fixtures }) => 'varianceRecorder' in fixtures)!;

describe('enterDescribes', () => {
  // A worker that cannot say a hook's describe throws once, at setup, and the
  // same for every test after; each case loads the module fresh for that.
  const fresh = async () => {
    vi.resetModules();
    return await import('./preconditions.js');
  };
  const worker = (fields: object): TestInfo =>
    ({
      _currentHookType: () => undefined,
      _timeoutManager: { _running: { runnable: { type: 'beforeEach' } } },
      ...fields,
    }) as unknown as TestInfo;

  it('throws at setup naming the internal it lacks and the installed Playwright, then every test the same', async () => {
    const { enterDescribes, playwrightVersion } = await fresh();
    const refusal = `Playwright ${playwrightVersion()} has no TestInfo._requireFile`;
    await expect(enterDescribes(worker({}))).rejects.toThrow(refusal);
    await expect(enterDescribes(worker({ _requireFile: '/repo/tests/checkout.spec.ts' }))).rejects.toThrow(refusal);
  });

  const beforeEachIn = (suite: Loaded, ...titles: string[]): object => {
    const found = titles.reduce((at, title) => at._entries.find((entry) => entry.title === title)!, suite);
    return found._hooks.find((hook) => hook.type === 'beforeEach')!.location;
  };

  it('places a running beforeEach at the describe that declared it, by the location object Playwright made for it', async () => {
    const root = await loaded();
    const { enterDescribes, playwrightStanding } = await fresh();
    await enterDescribes(worker({ _requireFile: flags }));
    // A second test of the same file finds it read.
    await enterDescribes(worker({ _requireFile: flags }));
    const standingAt = (location: object) => {
      vi.spyOn(test, 'info').mockReturnValue({
        ...infoWith(() => 'beforeEach'),
        _timeoutManager: { _running: { runnable: { type: 'beforeEach', location } } },
      } as unknown as TestInfo);
      return playwrightStanding(() => 'tests/checkout.spec.ts')();
    };
    const key = 'tests/checkout.spec.ts\u0000t1';
    expect(standingAt(beforeEachIn(root))).toEqual({ at: 'beforeEach', key, depth: 0 });
    expect(standingAt(beforeEachIn(root, 'flag on'))).toEqual({ at: 'beforeEach', key, depth: 1 });
    // One helper line declares both: equal locations, two objects, two depths.
    const outer = beforeEachIn(root, 'tier outer');
    const inner = beforeEachIn(root, 'tier outer', 'tier inner');
    expect(inner).toEqual(outer);
    expect(standingAt(outer)).toEqual({ at: 'beforeEach', key, depth: 1 });
    expect(standingAt(inner)).toEqual({ at: 'beforeEach', key, depth: 2 });
    expect(standingAt({ ...inner })).toMatchObject({ at: 'outside' });
  });

  it('answers how many tests the file declares, at any depth, and none for a file that only helped load it', async () => {
    const { enterDescribes } = await fresh();
    expect(await enterDescribes(worker({ _requireFile: flags, file: flags }))).toBe(3);
    expect(await enterDescribes(worker({ _requireFile: flags, file: '/repo/tests/helper.ts' }))).toBe(0);
  });

  // Ours are the fixtures here: the file extends its `test` with them.
  it.each([
    ['a worker fixture', { title: 'varianceRecorder', phase: 'setup', location }, true],
    // After a test that failed, Playwright tears it down while that test is still the one that runs.
    ['a worker fixture torn down', { title: 'varianceRecorder', phase: 'teardown', location }, true],
    ['a fixture of the test', { title: 'varianceDocuments', phase: 'setup', location }, false],
    ['one the file does not declare', { title: 'unheard of', phase: 'setup', location }, true],
    // Playwright shares a worker fixture of its own titled `context`, beside the test's.
    ['the context Playwright makes for the test', { title: 'context', phase: 'setup', location: undefined }, false],
    ['no fixture', undefined, undefined],
  ])('says whether the worker shares the fixture that runs now: %s', async (_, fixture, shared) => {
    const { enterDescribes, runsForWorker } = await fresh();
    await enterDescribes(worker({ _requireFile: flags }));
    expect(runsForWorker(worker({ _timeoutManager: { _running: { runnable: { fixture } } } }))).toBe(shared);
  });

  it('knows a fixture by the `extend` that declares it, whatever title it wears', async () => {
    const { enterDescribes, runsForWorker } = await fresh();
    const running = (fixture: object) => runsForWorker(worker({ _timeoutManager: { _running: { runnable: { fixture } } } }));
    // An automatic worker fixture is set up before the first test, and so before its file is read.
    expect(running({ title: 'depot', location: undefined })).toBe(true);
    const [location, override] = [{ file: '/repo/fixtures.ts' }, { file: '/repo/more.ts' }];
    const fixtures = layersOf(await loaded());
    const layers = [
      { location, fixtures: { shop: [() => {}, { scope: 'worker', title: 'page' }], cart: [() => {}, { title: 'a cart' }],
        till: [() => {}, { title: 'a till' }], tills: [() => {}, { scope: 'worker', title: 'a till' }] } },
      { location: override, fixtures: { shop: () => {} } },
      { location: { file: '/repo/node_modules/playwright-depot/index.js' }, fixtures: { depot: [() => {}, { scope: 'worker' }] } },
    ];
    fixtures.push(...layers);
    const use = { location: { file: flags }, fixtures: { cart: () => {}, context: () => {},
      // For another `test` of the file: this one has no `elsewhere`, which Playwright's resolver reports.
      stall: ({ elsewhere }: { elsewhere: unknown }) => elsewhere } };
    (await loaded())._use.push(use);
    try {
      await enterDescribes(worker({ _requireFile: flags }));
      expect(running({ title: 'page', location })).toBe(true);
      expect(running({ title: 'a cart', location })).toBe(false);
      // Where one `extend` gives two of them one title, either may be the one running.
      expect(running({ title: 'a till', location })).toBe(true);
      // A `test.use` overrides it from the file, which is no `extend`.
      expect(running({ title: 'a cart', location: use.location })).toBe(false);
      // Playwright shares a worker fixture of its own titled `context` too.
      expect(running({ title: 'context', location: use.location })).toBe(false);
      // An override that leaves the scope out has the one it overrides.
      expect(running({ title: 'shop', location: override })).toBe(true);
      // Playwright leaves out the location of a package whose folder name starts with its own too.
      expect(running({ title: 'depot', location: undefined })).toBe(true);
      expect(running({ title: 'a cart', location: undefined })).toBe(false);
    } finally {
      fixtures.splice(-layers.length);
      (await loaded())._use.pop();
    }
  });

  /** Playwright's own modules, as the worker's `require` caches them, whose resolver of fixtures a case replaces. */
  const common = () => {
    const playwright = createRequire(createRequire(import.meta.url).resolve('@playwright/test'));
    const path = playwright.resolve('playwright/lib/common');
    playwright(path);
    return playwright.cache[path]!;
  };
  type Pool = { _registrations: Map<string, Record<string, unknown>> };
  type PoolOf = new (...args: unknown[]) => Pool;
  /** The installed resolver, whose every declaration no longer says `field`. */
  const without = (field: string) => (FixturePool: PoolOf) =>
    class extends FixturePool {
      constructor(...args: unknown[]) {
        super(...args);
        for (const each of this._registrations.values()) delete each[field];
      }
    };
  it.each([
    ['there is no resolver', () => undefined],
    ['the resolver keeps no declarations', () => class {}],
    ['a declaration does not say its scope', without('scope')],
    ['a declaration does not say where it stands', without('location')],
    ['a declaration does not say its name', without('name')],
  ])('takes a fixture for the worker\'s where %s', async (_, change) => {
    const module = common();
    const kept = module.exports as { fixtures: { FixturePool: PoolOf } };
    module.exports = { ...kept, fixtures: { ...kept.fixtures, FixturePool: change(kept.fixtures.FixturePool) } };
    const fixtures = layersOf(await loaded());
    fixtures.push({ location: { file: '/repo/node_modules/playwright-depot/index.js' }, fixtures: { depot: [() => {}, { scope: 'worker' }] } });
    try {
      const { enterDescribes, runsForWorker } = await fresh();
      await enterDescribes(worker({ _requireFile: flags }));
      const running = (fixture: object) => runsForWorker(worker({ _timeoutManager: { _running: { runnable: { fixture } } } }));
      expect([running({ title: 'varianceRecorder', location }), running({ title: 'depot', location: undefined })]).toEqual([true, true]);
    } finally {
      fixtures.pop();
      module.exports = kept;
    }
  });

  it('starts where suites do not say what `test.use` gave them, and takes such a fixture for the worker\'s', async () => {
    const root = await loaded();
    const { _use: kept } = root;
    delete (root as Partial<Loaded>)._use;
    try {
      const { enterDescribes, runsForWorker } = await fresh();
      await enterDescribes(worker({ _requireFile: flags }));
      const fixture = { title: 'context', location: { file: flags } };
      expect(runsForWorker(worker({ _timeoutManager: { _running: { runnable: { fixture } } } }))).toBe(true);
    } finally {
      root._use = kept;
    }
  });

  it.each(['_type', '_hooks', '_entries'] as const)(
    'throws at setup for a suite tree whose suites carry no %s',
    async (field) => {
      const root = await loaded();
      const kept = root[field];
      delete (root as Partial<Loaded>)[field];
      try {
        const { enterDescribes, playwrightVersion } = await fresh();
        await expect(enterDescribes(worker({ _requireFile: flags }))).rejects.toThrow(
          `Playwright ${playwrightVersion()} has no Suite.${field}`,
        );
      } finally {
        Object.assign(root, { [field]: kept });
      }
    },
  );

  it.each([
    ['TestInfo._currentHookType()', { _currentHookType: undefined }],
    ['TestInfo._timeoutManager._running.runnable', { _timeoutManager: { _running: {} } }],
  ])('throws at setup for a worker with no %s', async (internal, fields) => {
    const { enterDescribes, playwrightVersion } = await fresh();
    await expect(enterDescribes(worker({ _requireFile: flags, ...fields }))).rejects.toThrow(
      `Playwright ${playwrightVersion()} has no ${internal}`,
    );
  });

  // That the installed Playwright has every internal read, and that they say
  // the right describe, is the real run in `preconditions.chromium.test.ts`.
  it('reaches the installed test loader, which holds no tree for a file its worker never loaded', async () => {
    const { enterDescribes, playwrightVersion } = await fresh();
    expect(playwrightVersion()).toMatch(/^\d+\.\d+\.\d+/);
    await expect(enterDescribes(worker({ _requireFile: '/repo/tests/never-loaded.spec.ts' }))).rejects.toThrow(
      `has no suite tree cached for /repo/tests/never-loaded.spec.ts in the testLoader its worker used`,
    );
  });
});
