/**
 * What a Playwright worker is running now, which it knows and does not publish.
 *
 * Two questions are answered from the worker's internals, so that one file reads
 * them: where a `variancePrecondition` call stands, and, for the journeys, whether
 * the fixture that runs is the worker's or the test's. An internal that is missing
 * is said, never guessed around.
 */

import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, sep } from 'node:path';
import { test, type TestInfo } from '@playwright/test';
import type { PreconditionStanding } from '@variance-authority/sense/journal';
import { caseKey, testOf } from './test-coordinate.js';

/** Where Playwright says a function was declared: one object per declaration. */
interface Location {
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

/** The parts of the loader's suite tree this module reads. */
interface LoadedSuite {
  readonly _type?: unknown;
  readonly _entries?: unknown;
  readonly _hooks?: unknown;
  /** What `test.use` gave it. A fixture of one that does not say has no scope to read, so it counts as the worker's. */
  readonly _use?: readonly object[];
}

interface LoadedTest {
  readonly location: Location;
  /** The `test` it was declared with, whose `fixtures` Playwright's resolver takes as they are. */
  readonly _testType?: { readonly fixtures: readonly object[] };
}

/** One declaration of a fixture as Playwright resolved it, and the one it overrides. */
interface Registration {
  readonly name: string;
  readonly customTitle?: string;
  readonly location?: Location;
  readonly scope: string;
  readonly super?: Registration;
}

/** Playwright's own resolver of fixtures, which its worker sets them up by. */
type FixturePool = new (fixtures: readonly object[], onError: () => void) => { readonly _registrations: ReadonlyMap<string, Registration> };

interface LoadedHook {
  readonly type: string;
  readonly location: Location;
}

/** The fixture Playwright sets up or tears down now, by the title its reports give it. */
interface RunningFixture {
  readonly title: string;
  /** The `extend` that declared it, which is its layer's own `location`; nothing where Playwright takes it for its own. */
  readonly location?: Location | undefined;
}

/** The parts of a worker's `TestInfo` that Playwright keeps to itself. */
interface WorkerTestInfo {
  readonly _currentHookType?: unknown;
  readonly _requireFile?: unknown;
  readonly _timeoutManager?: { readonly _running?: { readonly runnable?: { readonly location?: Location; readonly fixture?: RunningFixture } } };
}

/** How many `describe`s enclose each `beforeEach` read so far, by its declared location. */
const depths = new WeakMap<Location, number>();

/** The test files read so far, each with how many tests every file it loaded declares: a helper may declare some. */
const read = new Map<string, Map<string, number>>();

/** The `test`s the files read so far declare tests with. */
const testTypes = new Set<NonNullable<LoadedTest['_testType']>>();

/** What those files hand to `test.use`, each as Playwright keeps it: one more layer of fixtures. */
const uses: object[] = [];

/** Every declaration behind those, as Playwright resolves it, once one was asked for since the last file was read. */
let registrations: readonly Registration[] | undefined;

/** Why this worker cannot say a hook's `describe`, once found. */
let unread: Error | undefined;

/**
 * Read which `describe` declared each `beforeEach` in a test's file, before
 * its hooks run, and answer how many tests that file declares.
 *
 * Every read here is of something Playwright keeps to itself. When one is
 * missing this throws, in the worker, naming that internal and the installed
 * Playwright, and throws the same for every test after: a worker that cannot
 * say a hook's `describe` fails at setup, not at the first precondition a hook
 * happens to say.
 */
export async function enterDescribes(testInfo: TestInfo): Promise<number> {
  if (unread !== undefined) throw unread;
  try {
    return (await readDescribes(testInfo)).get(testInfo.file) ?? 0;
  } catch (error) {
    unread = error as Error;
    throw unread;
  }
}

/** The test file the worker loaded to run a test, which may take its tests from others: `testInfo.file` is the one that declares it. */
export function loadedFile(testInfo: TestInfo): string {
  const file = (testInfo as unknown as WorkerTestInfo)._requireFile;
  if (typeof file !== 'string') throw missing('TestInfo._requireFile');
  return file;
}

/**
 * Whether a fixture the whole worker shares is being set up or torn down now, or
 * nothing where Playwright names no fixture that runs. A fixture whose scope cannot
 * be read counts as one: what it asks for is then kept for every spec, and none is
 * skipped over it.
 *
 * Playwright publishes no scope, so this reads what it keeps to itself, as ADR-0104
 * decides: its own resolver says the scope, and only who a request is charged to
 * follows from it.
 */
export function runsForWorker(testInfo: TestInfo): boolean | undefined {
  const fixture = (testInfo as unknown as WorkerTestInfo)._timeoutManager?._running?.runnable?.fixture;
  if (fixture === undefined) return undefined;
  if (registrations === undefined) {
    const found: Registration[] = [];
    registrations = found;
    try {
      for (const { fixtures } of testTypes) {
        const { FixturePool } = fromCommon<{ FixturePool: FixturePool }>('fixtures');
        for (const last of new FixturePool([...fixtures, ...uses], () => {})._registrations.values()) {
          for (let each: Registration | undefined = last; each !== undefined; each = each.super) found.push(each);
        }
      }
    } catch {
      // A resolver of another shape: with no declaration read, every fixture is the worker's.
      registrations = [];
    }
  }
  const titled = registrations.filter(({ name, customTitle }) => (customTitle || name) === fixture.title);
  // Playwright says no location for its own, and those a worker shares open no page. It says none
  // either for a package whose folder's name starts with its own, whose registration has one.
  if ('location' in fixture && fixture.location === undefined) {
    return titled.length === 0 || titled.some(({ scope, location }) => scope !== 'test' && !location?.file.startsWith(playwrightFolder() + sep));
  }
  // Two fixtures may wear one title, so the `extend` or `test.use` that declared this one tells them apart.
  const declared = titled.filter(({ location }) => location === fixture.location);
  return declared.length === 0 || declared.some(({ scope }) => scope !== 'test');
}

/**
 * The worker runs a test from a clone of the file's suite tree, which its loader
 * keeps per file, and a clone shares its hooks with the tree it was made from. So
 * the tree is read once per file, and a running hook is found by the location object
 * Playwright made when it was declared, which the worker's timeout slot holds. No
 * filter has narrowed the tests this tree declares.
 */
async function readDescribes(testInfo: TestInfo): Promise<ReadonlyMap<string, number>> {
  const worker = testInfo as unknown as WorkerTestInfo;
  if (typeof worker._currentHookType !== 'function') throw missing('TestInfo._currentHookType()');
  if (worker._timeoutManager?._running?.runnable === undefined) {
    throw missing('TestInfo._timeoutManager._running.runnable');
  }
  const file = loadedFile(testInfo);
  const known = read.get(file);
  if (known !== undefined) return known;
  let root: LoadedSuite;
  try {
    // A file the loader has cached comes back from the cache. It is called
    // without the config a first load needs, so a file it does not hold — a
    // second copy of Playwright, with a cache of its own — rejects before
    // anything is loaded, as does a Playwright whose loader is elsewhere.
    root = await fromCommon<{ loadTestFile: (file: string) => Promise<LoadedSuite> }>('testLoader').loadTestFile(file);
  } catch {
    throw missing(`suite tree cached for ${file} in the testLoader its worker used`);
  }
  const tests = new Map<string, number>();
  registrations = undefined;
  readSuite(root, 0, tests);
  read.set(file, tests);
  return tests;
}

function readSuite(suite: LoadedSuite, enclosing: number, tests: Map<string, number>): void {
  if (typeof suite._type !== 'string') throw missing('Suite._type');
  if (!Array.isArray(suite._hooks)) throw missing('Suite._hooks');
  if (!Array.isArray(suite._entries)) throw missing('Suite._entries');
  uses.push(...(suite._use ?? []));
  const depth = suite._type === 'describe' ? enclosing + 1 : enclosing;
  for (const hook of suite._hooks as readonly LoadedHook[]) {
    if (hook.type === 'beforeEach') depths.set(hook.location, depth);
  }
  for (const entry of suite._entries as readonly (LoadedSuite | LoadedTest)[]) {
    if ('_entries' in entry) {
      readSuite(entry, depth, tests);
    } else {
      const { location: { file }, _testType: testType } = entry as LoadedTest;
      if (testType !== undefined) testTypes.add(testType);
      tests.set(file, (tests.get(file) ?? 0) + 1);
    }
  }
}

/**
 * Where a call stands, asked at the moment it is made. `test.info()` names the test
 * in the body and in every hook; `_currentHookType` says which hook. A call it cannot
 * tell from a `beforeAll`'s is placed on no case, not guessed to be the body's.
 *
 * @param owner The file a test's case is filed under, as the recorder spells it.
 */
export function playwrightStanding(owner: (testInfo: TestInfo) => string): () => PreconditionStanding {
  return () => {
    let info: TestInfo;
    try {
      info = test.info();
    } catch {
      return { at: 'outside', because: 'ran outside a running test' };
    }
    const worker = info as unknown as WorkerTestInfo;
    const hookType = worker._currentHookType;
    if (typeof hookType !== 'function') {
      return { at: 'outside', because: 'ran in a Playwright worker that does not say which hook is running' };
    }
    const key = caseKey(owner(info), testOf(info).id);
    const hook = (hookType as () => string | undefined).call(info);
    switch (hook) {
      case undefined:
        return { at: 'case', key };
      case 'beforeEach': {
        const location = worker._timeoutManager?._running?.runnable?.location;
        const depth = location === undefined ? undefined : depths.get(location);
        if (depth === undefined) {
          return {
            at: 'outside',
            because: `ran in a beforeEach whose describe Playwright ${playwrightVersion()} did not say; say it in the test body`,
          };
        }
        return { at: 'beforeEach', key, depth };
      }
      case 'afterEach':
        return { at: 'after' };
      default:
        return { at: 'outside', because: `ran in a ${hook}, which runs for no one test` };
    }
  };
}

/** Playwright as the worker loaded it, resolved through `@playwright/test`. */
function fromPlaywright(): NodeJS.Require {
  return createRequire(createRequire(import.meta.url).resolve('@playwright/test'));
}

/**
 * A module of the worker's own, resolved through `@playwright/test` so it is
 * the instance the worker used: its loader, with the suite trees it cached, or
 * its resolver of fixtures.
 *
 * Playwright from 1.60 bundles them into `lib/common/index.js`; before it each
 * is a file of its own, which no export names and the worker requires by that
 * path. Either is reached by file path from the installed package.
 */
function fromCommon<Module>(name: 'testLoader' | 'fixtures'): Module {
  const common = join(playwrightFolder(), 'lib/common');
  const separate = join(common, `${name}.js`);
  if (existsSync(separate)) return fromPlaywright()(separate) as Module;
  return (fromPlaywright()(join(common, 'index.js')) as Record<typeof name, Module>)[name];
}

/** Where the installed Playwright is. */
function playwrightFolder(): string {
  return dirname(fromPlaywright().resolve('playwright/package.json'));
}

/** The installed Playwright's version, as its package says it. */
export function playwrightVersion(): string {
  return (fromPlaywright()('playwright/package.json') as { version: string }).version;
}

function missing(internal: string): Error {
  return new Error(
    `variancePrecondition cannot say which describe declared a beforeEach: Playwright ${playwrightVersion()} has no ${internal}`,
  );
}
