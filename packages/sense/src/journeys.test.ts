import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { caseBody } from './checkout-lines.js';
import { forksBetween, journeysAmong, journeysAround, journeyMap, journeysPath, pathsThrough, prepareJourneys, testCompositions, testGroups, testsRan } from './journeys.js';
import { updateSourceIndex } from './published.js';
import { sourceIndexPath } from './source-index.js';
import { recordOfCases, withCaseSections } from './test-selection/case-record.js';
import { CrossingSets } from './test-selection/crossing-sets.js';
import { encodeSetExecutionIndex } from './test-selection/execution-set-format.js';
import { encodeTestCoverage } from './test-selection/format.js';
import { framedHeader } from './test-selection/format-layout.js';
import { RecordWithoutCoverage } from './test-selection/format-validation.js';
import { testCoverageFile } from './test-selection/record-location.js';

/**
 * Journeys prepared beside a published index from a recording, and asked about:
 * one case calls `get`, which calls `put` in the same file, and both are
 * recorded as run by it.
 */

const region = (kind: string, name: string, startLine: number, endLine: number) =>
  ({ kind, name, path: name, startLine, endLine, source: true });

/** One case that ran both functions, and `idle` more that ran neither. */
function recording(idle = 0): Buffer {
  const tests = [{ id: 'api > gets', file: 'test/api.test.ts', name: 'gets' }];
  for (let at = 0; at < idle; at += 1) tests.push({ id: `api > idle ${at}`, file: 'test/api.test.ts', name: `idle ${at}` });
  const sets = new CrossingSets(tests.length);
  return encodeSetExecutionIndex({
    tests,
    modules: [
      {
        file: 'src/api.ts',
        blocks: [region('module', '', 1, 6), region('function', 'get', 1, 3), region('function', 'put', 4, 6)],
        called: Uint32Array.of(sets.intern([]), sets.intern([0]), sets.intern([0])),
        loaded: Uint8Array.of(1, 0, 0),
      },
    ],
    sets: sets.pool(),
  });
}

let root: string;

/** The record a run leaves at `commit`, the checkout's own unless named, carrying `index` as its cases; `null` names none. */
function record(index: Uint8Array, commit: string | null = head()): void {
  const at = testCoverageFile(root);
  mkdirSync(dirname(at), { recursive: true });
  const coverage = encodeTestCoverage({ version: 3, instrumentation: 'fixture', tests: [], modules: [], ...(commit === null ? {} : { commit }) });
  writeFileSync(at, withCaseSections(coverage, { index }));
}

function head(): string {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
}

function write(path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

beforeEach(() => {
  process.env['XDG_CACHE_HOME'] = mkdtempSync(join(tmpdir(), 'va-journeys-cache-'));
  root = realpathSync(mkdtempSync(join(tmpdir(), 'va-journeys-')));
  write('package.json', JSON.stringify({ name: '@t/api', private: true }));
  write('src/api.ts', 'export function get(id: string) {\n  return put(id);\n}\nexport function put(id: string) {\n  return id;\n}\n');
  write('test/api.test.ts', "import { get } from '../src/api.js';\nit('gets', () => get('x'));\n");
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init', '--quiet');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'fixture');
});

afterEach(() => {
  delete process.env['XDG_CACHE_HOME'];
});

it('reports the first coverage error in suite order', () => {
  write('variance.config.json', JSON.stringify({ suites: { a: { kind: 'unit' }, z: { kind: 'integration' } } }));
  const index = recording();
  const coverage = encodeTestCoverage({ version: 3, instrumentation: 'fixture', commit: head(), tests: [], modules: [] });
  const unsupported = withCaseSections(coverage, { index });
  const header = framedHeader(unsupported)!;
  unsupported.fill(0, 4, 4 + unsupported.readUInt32LE(0));
  unsupported.write(JSON.stringify({ ...header, version: 1 }), 4);
  for (const [suite, bytes] of [['a', recordOfCases({ index })], ['z', unsupported]] as const) {
    const at = testCoverageFile(root, { suite });
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, bytes);
  }

  expect(() => testsRan(root, 'test/api.test.ts', 'gets')).toThrow(RecordWithoutCoverage);

  writeFileSync(testCoverageFile(root, { suite: 'a' }), unsupported);
  expect(() => testsRan(root, 'test/api.test.ts', 'gets')).toThrow('unsupported test coverage version: 1');
});

describe('the journeys prepared beside the index', () => {
  it('say none are prepared before anything is recorded, where the recording was looked for, and answer with no suite', async () => {
    await updateSourceIndex(root);
    const [only] = await prepareJourneys(root);

    expect(only).toEqual({ out: journeysPath(sourceIndexPath(root)), unprepared: `nothing is recorded at ${testCoverageFile(root)}` });
    expect(journeysAround(root, [{ file: 'src/api.ts' }])).toEqual([]);
  });

  it('name where the recording was looked for from the checkout when the cache is inside it', async () => {
    const shared = process.env['VARIANCE_AUTHORITY_CACHE'];
    process.env['VARIANCE_AUTHORITY_CACHE'] = join(root, '.cache');
    try {
      await updateSourceIndex(root);
      const [only] = await prepareJourneys(root);

      expect(only).toMatchObject({ unprepared: `nothing is recorded at ${relative(root, testCoverageFile(root))}` });
      expect(only && 'unprepared' in only ? only.unprepared : '').toMatch(/^nothing is recorded at \.cache\//u);
    } finally {
      process.env['VARIANCE_AUTHORITY_CACHE'] = shared;
    }
  });

  it('walk the recorded case once, keep the file while nothing it was made from changes, and answer a file and a line', async () => {
    await updateSourceIndex(root);
    record(recording());

    const [first] = await prepareJourneys(root);
    expect(first && 'prepared' in first ? first.prepared : first).toMatchObject({
      kept: false,
      cases: 1,
      functionsEntered: 2,
      placed: 2,
    });
    expect(first && 'prepared' in first ? first.prepared : first).not.toHaveProperty('tree');
    const [again] = await prepareJourneys(root);
    expect(again && 'prepared' in again && again.prepared.kept).toBe(true);

    const [{ answer }] = journeysAround(root, [{ file: 'src/api.ts' }, { file: 'src/api.ts', line: 5 }]) as [{ answer: import('./journeys.js').JourneysAnswer }];
    expect(answer.notPrepared ?? undefined).toBeUndefined();
    expect(answer.cases).toBe(1);
    expect(answer).not.toHaveProperty('tree');
    const [file, line] = answer.files;
    expect(file?.cases).toBe(1);
    expect(file?.flows).toMatchObject({ package: '@t/api', through: 1 });
    expect(line?.unplaced ?? undefined).toBeUndefined();
    expect(file?.blocks.map((block) => block.name)).toEqual(['get', 'put']);
    expect(file?.callers).toEqual([expect.objectContaining({ at: 'get', cases: 1 })]);
    expect(line?.focus?.name).toBe('put');
    expect(line?.focus?.callers).toEqual([expect.objectContaining({ name: 'get', file: 'src/api.ts', line: 1, end: 3, cases: 1 })]);

    // A recording made again after the walk is not answered from the walk.
    record(recording(1));
    const [{ answer: stale }] = journeysAround(root, [{ file: 'src/api.ts' }]) as [{ answer: import('./journeys.js').JourneysAnswer }];
    expect(stale.notPrepared).toBe('the recording changed after they were prepared');
  });

  // A recording's lines are coordinates in the tree it ran over: the working
  // tree is a different answer, so the walk does not run over it.
  // A recording that names no commit has no tree to walk, which is an absence;
  // a commit git cannot read is a fault, and the caller is told it failed.
  it('are not prepared from a recording that names no commit, and fail on one at a commit this checkout does not hold, and say why', async () => {
    await updateSourceIndex(root);
    record(recording(), null);
    expect(await prepareJourneys(root)).toEqual([{ out: journeysPath(sourceIndexPath(root)), unprepared: 'the recording names no commit' }]);

    record(recording(), '0123456789abcdef0123456789abcdef01234567');
    expect(await prepareJourneys(root)).toEqual([
      { out: journeysPath(sourceIndexPath(root)), failed: "commit 0123456789ab is not in this checkout's object store. Fetch it with `git fetch origin 0123456789abcdef0123456789abcdef01234567`, or check out every commit: `fetch-depth: 0` with `filter: tree:0` on `actions/checkout`" },
    ]);
  });

  // A recording that is there and does not read is a fault too, not an absence.
  it('fail on a recording whose commit does not read, and say why', async () => {
    await updateSourceIndex(root);
    record(recording());
    // The coverage's own header no longer reads; the case sections around it still do.
    const at = testCoverageFile(root);
    const bytes = readFileSync(at);
    bytes.fill(0, 0, 8);
    writeFileSync(at, bytes);
    const [prepared] = await prepareJourneys(root);
    expect(prepared).toEqual({ out: journeysPath(sourceIndexPath(root)), failed: expect.stringMatching(/^the recording at \S+coverage\.bin does not read \(.+\)$/) });
  });
});

describe('the body that declares a case', () => {
  it('is the lines of its `it` in the checkout, and absent for a case the file declares no body for', () => {
    expect(caseBody(root, 'test/api.test.ts', 'gets')).toEqual({ line: 2, end: 2 });
    expect(caseBody(root, 'test/api.test.ts', 'missing') ?? undefined).toBeUndefined();
    expect(caseBody(root, 'test/absent.test.ts', 'gets') ?? undefined).toBeUndefined();
  });
});

describe('the calls some of the cases placed', () => {
  /** `gets` runs `get` and `put`; `peeks` runs `get` alone. */
  function two(): Buffer {
    const tests = [
      { id: 'api > gets', file: 'test/api.test.ts', name: 'gets' },
      { id: 'api > peeks', file: 'test/api.test.ts', name: 'peeks' },
    ];
    const sets = new CrossingSets(tests.length);
    return encodeSetExecutionIndex({
      tests,
      modules: [
        {
          file: 'src/api.ts',
          blocks: [region('module', '', 1, 6), region('function', 'get', 1, 3), region('function', 'put', 4, 6)],
          called: Uint32Array.of(sets.intern([]), sets.intern([0, 1]), sets.intern([0])),
          loaded: Uint8Array.of(1, 0, 0),
        },
      ],
      sets: sets.pool(),
    });
  }

  it('are counted among the asked cases alone, and a case the recording does not hold is named', async () => {
    write('test/api.test.ts', "import { get } from '../src/api.js';\nit('gets', () => get('x'));\nit('peeks', () => get('y'));\n");
    execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-am', 'peeks'], { cwd: root, stdio: 'pipe' });
    await updateSourceIndex(root);
    record(two());
    await prepareJourneys(root);

    const call = (among: import('./journeys.js').JourneysAmong | undefined) =>
      among?.calls.map((placed) => `${placed.from?.name ?? 'test'}>${placed.to.name} ${placed.cases}/${placed.all}`);
    expect(call(journeysAmong(root, [0, 1]))).toEqual(['test>get 2/2', 'get>put 1/1']);
    const peeks = journeysAmong(root, [1, 9]);
    expect(call(peeks)).toEqual(['test>get 1/2']);
    expect(peeks?.outside).toEqual([9]);
    expect(journeysAmong(root, [0], 'no such suite')).toBeUndefined();
  });

  it('answer for the only declared suite when none is named', async () => {
    write('variance.config.json', JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
    await updateSourceIndex(root);
    record(recording());
    await prepareJourneys(root);

    expect(journeysAmong(root, [0])?.calls.map((placed) => placed.to.name).sort()).toEqual(['get', 'put']);
    expect(pathsThrough(root, { file: 'src/api.ts', line: 2 })).toBeDefined();
  });
});

describe('journeys read as masks', () => {
  /** `get` runs for all three cases; two take its branch and reach `put`. */
  function branched(): Buffer {
    const tests = ['finds', 'misses', 'finds again'].map((name) => ({ id: `api > ${name}`, file: 'test/api.test.ts', name }));
    const sets = new CrossingSets(tests.length);
    return encodeSetExecutionIndex({
      tests,
      modules: [
        {
          file: 'src/api.ts',
          blocks: [region('module', '', 1, 6), region('function', 'get', 1, 3), region('branch', '', 2, 2), region('function', 'put', 4, 6)],
          called: Uint32Array.of(sets.intern([]), sets.intern([0, 1, 2]), sets.intern([0, 2]), sets.intern([0, 2])),
          loaded: Uint8Array.of(1, 0, 0, 0),
          // The branch is `get`'s, the region around it; the functions are the module's.
          owner: Uint32Array.of(0xffffffff, 0, 1, 0),
        },
      ],
      sets: sets.pool(),
    });
  }

  it('answers the paths through a function and the forks between two off the recording alone', () => {
    record(branched());

    const paths = pathsThrough(root, { file: 'src/api.ts', line: 2 });
    expect(paths?.function?.name).toBe('get');
    expect(paths?.paths.map((path) => [path.cases, path.entered.map((block) => block.line), path.passage, path.smallest.name])).toEqual([
      [2, [2], true, 'finds'],
      [1, [], false, 'misses'],
    ]);
    expect(pathsThrough(root, { file: 'src/api.ts', line: 9 })?.notRecorded).toBe('no function the recording holds spans src/api.ts:9');

    const forks = forksBetween(root, { file: 'src/api.ts', line: 1 }, { file: 'src/api.ts', line: 5 });
    expect([forks?.reachedA, forks?.reachedB, forks?.both, forks?.connection?.alike, forks?.thin]).toEqual([3, 2, 2, 1, true]);
    // The miss shares a third of the connecting journey: it arrives by another road, not nearly.
    expect(forks?.sides?.map((side) => [side.end, side.only, side.near, side.best, side.forks ?? null])).toEqual([['a', 1, 0, 1 / 3, null]]);
    expect(pathsThrough(root, { file: 'src/api.ts', line: 2 }, 'no such suite')).toBeUndefined();

    // Two of three cases entered every region `finds` entered, so all of it is structure and it has no footprint:
    // it is alike the other two, which ran only structure as well.
    const [composed] = testCompositions(root, join(root, 'test/api.test.ts'), 'finds');
    const { composition } = composed ?? {};
    expect([composition?.test?.name, composition?.test?.blocks, composition?.structure, composition?.alike.map((other) => other.name)])
      .toEqual(['finds', 0, 3, ['misses', 'finds again']]);
    expect(composition?.own).toEqual([]);
    expect(testCompositions(root, 'test/api.test.ts')[0]?.composition.notRecorded).toBe(
      'test/api.test.ts declares 3 recorded tests; name one of them:\n  finds\n  finds again\n  misses',
    );

    // Without a name the same file is grouped: `finds` and `finds again` entered the same regions.
    const [{ groups } = { groups: undefined }] = testGroups(root, join(root, 'test/api.test.ts'));
    expect([groups?.tests, groups?.grouped, groups?.groups.map((group) => group.names)]).toEqual([3, 2, [['finds', 'finds again'], ['misses']]]);
    expect(testGroups(root, 'test')[0]?.groups.files).toEqual([{ file: 'test/api.test.ts', tests: 3, groups: 2, largest: 2 }]);
    expect(testGroups(root, '../elsewhere')[0]?.groups.notRecorded).toMatch(/outside the checkout/u);

    const map = journeyMap(root, 'src/api.ts');
    expect([map?.suite, map?.entered, map?.kept, map?.structure, map?.spine, map?.branches]).toEqual([3, 3, 3, 0, [], []]);
    expect(map?.tests.map((test) => [test.name, test.blocks, test.alike])).toEqual([
      ['misses', 1, 0],
      ['finds', 3, 1],
      ['finds again', 3, 1],
    ]);
    expect(map?.functions.map((held) => [held.function.name, held.cases, held.paths.length])).toEqual([
      ['get', 3, 2],
      ['put', 2, 1],
    ]);
    expect(journeyMap(root, 'src/api.ts', ['AGAIN'])?.tests.map((test) => test.name)).toEqual(['finds again']);
  });

  it('compose a test that no other case shares into its own layer alone', () => {
    record(recording(3));

    const [composed] = testCompositions(root, 'test/api.test.ts', 'gets');
    const { composition } = composed ?? {};
    expect([composition?.suite, composition?.test?.blocks, composition?.structure, composition?.explained]).toEqual([4, 2, 0, 0]);
    expect([composition?.pieces, composition?.wholes, composition?.reached]).toEqual([[], [], []]);
    expect(composition?.own.map((block) => `${block.file}:${block.line}`)).toEqual(['src/api.ts:1', 'src/api.ts:4']);
    expect(testCompositions(root, '../elsewhere.test.ts')[0]?.composition.notRecorded).toMatch(/elsewhere/u);
  });
});
