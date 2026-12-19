import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { changeHops, testCoverageFile, writeTestCoverage, type TestCoverage } from '@variance-authority/sense/test-selection';
import { parseArgs } from '../parse.js';
import { answerConfigless, withoutConfig } from './configless.js';
import { indexOutput } from './index-command.js';
import { selectOutput, selectSuite } from './select-command.js';
import { shardsOutput } from './shards-command.js';

// These cases are a workstation's: there a selection brings the index up to
// the checkout, and CI updates only an index it published. `ci-info` decides CI
// once, when it loads, so the module is cut rather than the variable stubbed.
vi.mock('ci-info', () => ({ isCI: false }));

// What the file system refuses an update is the index writer's; a read-only
// directory does not refuse root, who runs CI. One case sets this, and the
// writer answers with it instead of writing.
const refusal = vi.hoisted(() => ({ reason: undefined as string | undefined }));
vi.mock('@variance-authority/sense', async (original) => {
  const sense = await original<typeof import('@variance-authority/sense')>();
  return {
    ...sense,
    updateSourceIndex: (...args: Parameters<typeof sense.updateSourceIndex>) =>
      refusal.reason === undefined ? sense.updateSourceIndex(...args) : Promise.resolve({ refused: refusal.reason }),
  };
});

/**
 * `variance select --at-distance` over a record written to disk and a graph
 * read from a git checkout, as `test:since` reads them.
 *
 * `select-leg.test.ts` holds the leg to its partition over a hand-built
 * reading; these cases hold the same legs to what `index` and `select` measure
 * from a widget, a caller of it and a caller of that.
 */

const NEAR = 'test/near.test.ts';
const MID = 'test/mid.test.ts';
const FAR = 'test/far.test.ts';
const GHOST = 'test/ghost.test.ts';
const IDLE = 'test/idle.test.ts';
const WHOLE = [FAR, GHOST, IDLE, MID, NEAR];

describe('a leg read from a real record and a real graph', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-leg-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  it('cuts the selection by the hops the change travelled, as test:since does', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head));
    writeFileSync(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const skipOf = async (atDistance?: { from: number; to: number }) =>
      JSON.parse((await selectOutput({ cwd: root, format: 'json', ...(atDistance === undefined ? {} : { atDistance }) })).out);
    const all = await skipOf();
    const near = await skipOf({ from: 0, to: 2 });
    const end = await skipOf({ from: 3, to: Number.MAX_SAFE_INTEGER });

    expect(all.skip).toEqual([IDLE]);
    expect(near.skip).toEqual([FAR, GHOST, IDLE]);
    expect(near.left).toEqual([FAR, GHOST]);
    expect(end.skip).toEqual([IDLE, MID, NEAR]);
    expect(end.left).toEqual([MID, NEAR]);
  });

  it('carries `--at-distance` from the command line to the leg it cuts', async () => {
    const { root, head } = checkout();
    // The command line answers from the working directory, which the system
    // reports by its real path, so the record is kept under that path.
    await writeTestCoverage(testCoverageFile(realpathSync(root)), snapshot(head));
    writeFileSync(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const parsed = parseArgs(['select', '--at-distance', '0-2', '--format', 'json']);
    if (!withoutConfig(parsed)) throw new Error('`select` answers without a config');
    let out = '';
    await answerConfigless(parsed, { out: (text) => (out += text), err: () => {} });

    expect(JSON.parse(out)).toMatchObject({ leg: { from: 0, to: 2 }, skip: [FAR, GHOST, IDLE], left: [FAR, GHOST] });
  });

  it('counts the shards of the leg it is asked for, as the leg\'s shards split it', async () => {
    const { root, head } = checkout();
    const recorded = snapshot(head);
    await writeTestCoverage(testCoverageFile(root), { ...recorded, tests: recorded.tests.map((test) => ({ ...test, duration: 60_000 })) });
    writeFileSync(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    writeFileSync(join(root, 'collected.txt'), `${WHOLE.join('\n')}\n`);
    process.chdir(root);
    await indexOutput({ cwd: root });

    const count = async (atDistance?: { from: number; to: number }) =>
      JSON.parse(await shardsOutput({
        cwd: root, setup: 10_000, since: head, collected: 'collected.txt', format: 'json', ...(atDistance === undefined ? {} : { atDistance }),
      }));

    expect(await count()).toMatchObject({ files: 4, skipped: 1, shards: 4 });
    expect(await count({ from: 0, to: 2 })).toMatchObject({ files: 2, skipped: 3, shards: 2, matrix: ['1/2', '2/2'] });
  });

  it('runs only the changed file\'s own tests under a budget, and its importers when a leg is asked', async () => {
    const { root, head } = checkout();
    const recorded = snapshot(head);
    await writeTestCoverage(testCoverageFile(root), { ...recorded, tests: recorded.tests.map((test) => ({ ...test, duration: 1_000 })) });
    writeFileSync(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const own = await selectSuite({ root, budget: 15 });
    const asked = await selectSuite({ root, budget: 15, atDistance: { from: 0, to: 2, by: 'environment' } });

    expect([...own.skip].sort()).toEqual([FAR, GHOST, IDLE, MID]);
    expect(own.notes[0]).toBe('`VARIANCE_AUTHORITY_BUDGET=15` ran 1 of 4 selected, 1.0 s of 4.0 s recorded; 3 are left for CI:');
    expect([...asked.skip].sort()).toEqual([FAR, GHOST, IDLE]);
  });

  // The widget's own test calls `other` and never `widget`; the caller's test
  // calls `widget`, and so does the outer one, a hop further. Both changed.
  it('runs, under a budget, the nearest test entering the changed region the own test left', async () => {
    const TWO = [WIDGET, 'export function other(): string {', "  return 'b';", '}', ''].join('\n').replace('}\n\nexport', '}\nexport');
    const { root, head } = checkout({ 'src/widget.ts': TWO });
    const recorded = snapshot(head);
    const block = (ordinal: number, name: string, startLine: number, testFiles: readonly string[]) => ({
      source: true, ordinal, kind: 'function' as const, owner: 0, digest: digestString(name), name, path: name, startLine, endLine: startLine + 2, testFiles: [...testFiles],
    });
    await writeTestCoverage(testCoverageFile(root), {
      ...recorded,
      tests: recorded.tests.map((test) => ({ ...test, duration: 1_000 })),
      modules: [
        {
          file: 'src/widget.ts',
          sourceDigest: digestString(TWO),
          instrumented: true,
          blocks: [
            { source: true, ordinal: 0, kind: 'module', digest: digestString('src/widget.ts'), name: 'src/widget.ts', path: 'module', startLine: 1, endLine: 6, testFiles: [FAR, MID, NEAR] },
            block(1, 'widget', 1, [FAR, MID]),
            block(2, 'other', 4, [NEAR]),
          ],
        },
        ...recorded.modules.slice(1),
      ],
    });
    writeFileSync(join(root, 'src/widget.ts'), TWO.replace("return 'a';", "return 'z';").replace("return 'b';", "return 'y';"));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const guided = await selectSuite({ root, budget: 15 });

    expect([...guided.skip].sort()).toEqual([FAR, GHOST, IDLE]);
    expect(guided.notes).toContain('own tests entered 1 of 2 changed regions the selected tests entered; 1 other test file enters 1 more');
  });

  // `BOTH` imports the widget, and imports the caller that imports it too: it
  // is written for the caller, and loads the widget beside it.
  it('runs a test that imports the changed file beside a module of its own that imports it as an importer, not as the file\'s own test', async () => {
    const BOTH = 'test/both.test.ts';
    const { root, head } = checkout({ [BOTH]: "import { caller } from '../src/caller';\nimport { widget } from '../src/widget';\ncaller();\nwidget();\n" });
    const recorded = snapshot(head);
    await writeTestCoverage(testCoverageFile(root), {
      ...recorded,
      tests: [...recorded.tests, { file: BOTH, complete: true, preconditions: [] }].map((test) => ({ ...test, duration: 1_000 })),
      modules: [
        moduleOf('src/widget.ts', WIDGET, 3, [BOTH, FAR, GHOST, MID, NEAR], 'widget'),
        moduleOf('src/caller.ts', CALLER, 2, [BOTH, FAR, MID]),
        moduleOf('src/outer.ts', OUTER, 2, [FAR]),
      ],
    });
    writeFileSync(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const own = await selectSuite({ root, budget: 15 });
    const asked = await selectSuite({ root, budget: 15, atDistance: { from: 0, to: 2, by: 'environment' } });

    expect([...own.skip].sort()).toEqual([BOTH, FAR, GHOST, IDLE, MID]);
    expect([...asked.skip].sort()).toEqual([FAR, GHOST, IDLE]);
  });

  it('carries `--at-distance` from the command line to the count', () => {
    expect(parseArgs(['shards', '--setup', '1', '--since', 'main', '--collected', 'files.txt', '--at-distance', '0-2']))
      .toMatchObject({ atDistance: '0-2' });
  });

  // A test the record holds incomplete ran cases the record did not see, and
  // one of them may call what changed. The change entered nobody here, so the
  // test is selected by being incomplete, and it is one import from the change.
  it('runs a test the record never saw whole in the leg its hops from the change put it in', async () => {
    const { root, head } = checkout({ 'src/spare.ts': SPARE, [PARTIAL]: "import { untouched } from '../src/spare';\nuntouched();\n" });
    const recorded = snapshot(head);
    await writeTestCoverage(testCoverageFile(root), {
      ...recorded,
      tests: [...recorded.tests, { file: PARTIAL, complete: false, preconditions: [] }],
      modules: [...recorded.modules, spareModule()],
    });
    writeFileSync(join(root, 'src/spare.ts'), SPARE.replace("return 'b';", "return 'y';"));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const skipOf = async (atDistance: { from: number; to: number }) =>
      JSON.parse((await selectOutput({ cwd: root, format: 'json', atDistance })).out);
    const near = await skipOf({ from: 0, to: 2 });
    const end = await skipOf({ from: 3, to: Number.MAX_SAFE_INTEGER });

    expect(near.skip).not.toContain(PARTIAL);
    expect(near.distances).toContainEqual(expect.objectContaining({ test: PARTIAL, hops: 1 }));
    expect(end.left).toContain(PARTIAL);
    // Said by the leg that runs it, and by no other.
    const placedIn = /never saw whole and the change did not enter (is|are) placed in this leg/;
    expect(near.notes).toContain('1 test file the record never saw whole and the change did not enter is placed in this leg by the hops it ran to a changed file');
    expect(end.notes.filter((note: string) => placedIn.test(note))).toEqual([]);
  });

  it('runs, under a budget with no distance asked, a test the record never saw whole within two imports of the change', async () => {
    const { root, head } = checkout({
      'src/spare.ts': SPARE,
      'src/relay.ts': "import { untouched } from './spare';\nexport const relay = () => untouched();\n",
      [PARTIAL]: "import { relay } from '../src/relay';\nrelay();\n",
    });
    const recorded = snapshot(head);
    await writeTestCoverage(testCoverageFile(root), {
      ...recorded,
      tests: [...recorded.tests, { file: PARTIAL, complete: false, preconditions: [] }].map((test) => ({ ...test, duration: 1_000 })),
      modules: [
        ...recorded.modules,
        spareModule(),
        {
          file: 'src/relay.ts',
          sourceDigest: digestString("import { untouched } from './spare';\nexport const relay = () => untouched();\n"),
          instrumented: true,
          blocks: [{ source: true, testFiles: [PARTIAL], ordinal: 0, kind: 'module', digest: digestString('src/relay.ts'), name: 'src/relay.ts', path: 'module', startLine: 1, endLine: 2 }],
        },
      ],
    });
    writeFileSync(join(root, 'src/spare.ts'), SPARE.replace("return 'b';", "return 'y';"));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const guided = await selectSuite({ root, budget: 15 });

    expect(guided.reading.distances).toContainEqual(expect.objectContaining({ test: PARTIAL, hops: 2 }));
    expect(guided.skip).not.toContain(PARTIAL);
    expect(guided.notes).toContain('1 test file within two imports the record never saw whole runs as well');
  });

  // A file whose every case skipped, such as a browser file with no page built,
  // is recorded incomplete with only the modules it loaded. When an edit lands
  // in one of those, it runs at its hops.
  it('runs a file whose every case skipped in the leg of its hops to a changed file it loaded', async () => {
    const LOADED = 'test/loaded.chromium.test.ts';
    const { root, head } = checkout({
      'src/spare.ts': SPARE,
      [LOADED]: "import { spare } from '../src/spare';\nit.skip('spare', () => spare());\n",
    });
    const recorded = snapshot(head);
    const spare = spareModule();
    await writeTestCoverage(testCoverageFile(root), {
      ...recorded,
      tests: [...recorded.tests, { file: LOADED, complete: false, preconditions: [] }],
      modules: [...recorded.modules, { ...spare, blocks: spare.blocks.map((block) => ({ ...block, testFiles: [], loadedBy: [LOADED] })) }],
    });
    writeFileSync(join(root, 'src/spare.ts'), SPARE.replace("return 'b';", "return 'y';"));
    process.chdir(root);
    await indexOutput({ cwd: root });

    const skipOf = async (atDistance: { from: number; to: number }) =>
      JSON.parse((await selectOutput({ cwd: root, format: 'json', atDistance })).out);
    const near = await skipOf({ from: 0, to: 2 });
    const end = await skipOf({ from: 3, to: Number.MAX_SAFE_INTEGER });

    expect(near.distances).toContainEqual(expect.objectContaining({ test: LOADED, hops: 1 }));
    expect(near.skip).not.toContain(LOADED);
    expect(end.left).toContain(LOADED);
  });

  // The index predates the file and its test; the run that recorded them came after.
  it('places a test by its hops to a file added since the last index, with no index in between', async () => {
    const FRESH = 'test/fresh.test.ts';
    const { root } = checkout();
    process.chdir(root);
    await indexOutput({ cwd: root });
    writeFileSync(join(root, 'src/fresh.ts'), WIDGET.replace('widget', 'fresh'));
    writeFileSync(join(root, FRESH), "import { fresh } from '../src/fresh';\nfresh();\n");
    execFileSync('git', ['add', '-A'], { cwd: root });
    execFileSync('git', ['commit', '--quiet', '-m', 'a file and its test'], { cwd: root });
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const recorded = snapshot(head);
    await writeTestCoverage(testCoverageFile(root), {
      ...recorded,
      tests: [...recorded.tests, { file: FRESH, complete: true, preconditions: [] }],
      modules: [...recorded.modules, moduleOf('src/fresh.ts', WIDGET.replace('widget', 'fresh'), 3, [FRESH], 'fresh')],
    });
    writeFileSync(join(root, 'src/fresh.ts'), WIDGET.replace('widget', 'fresh').replace("return 'a';", "return 'z';"));

    const near = JSON.parse((await selectOutput({ cwd: root, format: 'json', atDistance: { from: 0, to: 1 } })).out);

    expect(near.distances).toContainEqual(expect.objectContaining({ test: FRESH, hops: 1 }));
    expect(near.skip).not.toContain(FRESH);
  });

  // Both files were indexed; the test moved from one to the other after the
  // index, and the run that recorded it came after the move.
  it('places a test by its hops to a file it imports since the last index, though the index held both files', async () => {
    const { root } = checkout({ 'src/spare.ts': SPARE, [PARTIAL]: "import { widget } from '../src/widget';\nwidget();\n" });
    process.chdir(root);
    await indexOutput({ cwd: root });
    writeFileSync(join(root, PARTIAL), "import { untouched } from '../src/spare';\nuntouched();\n");
    execFileSync('git', ['commit', '--quiet', '-am', 'the test imports the spare'], { cwd: root });
    const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const recorded = snapshot(head);
    await writeTestCoverage(testCoverageFile(root), {
      ...recorded,
      tests: [...recorded.tests, { file: PARTIAL, complete: false, preconditions: [] }],
      modules: [...recorded.modules, spareModule()],
    });
    writeFileSync(join(root, 'src/spare.ts'), SPARE.replace("return 'b';", "return 'y';"));

    const near = JSON.parse((await selectOutput({ cwd: root, format: 'json', atDistance: { from: 0, to: 1 } })).out);

    expect(near.distances).toContainEqual(expect.objectContaining({ test: PARTIAL, hops: 1 }));
    expect(near.skip).not.toContain(PARTIAL);
  });

  it('runs every selected test in the leg when the index cannot be brought up to the checkout', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head));
    process.chdir(root);
    await indexOutput({ cwd: root });
    writeFileSync(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    refusal.reason = 'EACCES: permission denied';
    try {
      const near = JSON.parse((await selectOutput({ cwd: root, format: 'json', atDistance: { from: 0, to: 2 } })).out);

      expect(near.skip).toEqual([IDLE]);
      expect(near.left).toEqual([]);
      expect(near.notes[0]).toMatch(/^`--at-distance 0-2` runs every selected test file: the hops are measured on a graph that is not the checkout's, because the source index at .* could not be updated to the checkout: /);
    } finally {
      refusal.reason = undefined;
    }
  });

  // 8633dd2a took these out of `0-2` for their browser start-up; placed by hops, they are back.
  it.todo(
    'pays no browser start-up in `0-2` for a file whose every case skipped, while a test a partial run demoted keeps its hops — needs the record to tell a file whose every case skipped from a test a partial run demoted, and `verify:near` timings to say whether the start-up is paid again',
  );
});

describe('shards of one run handed the reading `plan` made', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-hand-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  // #2828: one shard's git failed to read the change, so it declined and placed
  // every file while its sibling placed the selection, and both ran one file.
  it('place one selection when one shard cannot read the change from git', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head));
    writeFileSync(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    process.chdir(root);
    await indexOutput({ cwd: root });
    const hand = join(mkdtempSync(join(tmpdir(), 'va-select-hand-')), 'unit.json');
    await shardsOutput({ cwd: root, since: head, atDistance: { from: 0, to: 2 }, hand, format: 'json' });

    const wave = { atDistance: { from: 0, to: 2, by: 'environment' as const }, placeAtDistance: { from: 0, to: Number.MAX_SAFE_INTEGER }, beneath: true };
    const read = async () => {
      const { skip, declined, placing } = await selectSuite({ root, ...wave, reading: hand });
      return { skip: [...skip].sort(), declined, placing: [...(placing?.skip ?? [])].sort() };
    };
    const first = await read();
    vi.stubEnv('GIT_OBJECT_DIRECTORY', mkdtempSync(join(tmpdir(), 'va-select-hand-objects-')));
    const second = await read();

    expect(first).toEqual({ skip: [FAR, GHOST, IDLE], declined: undefined, placing: [IDLE] });
    expect(second).toEqual(first);
    // Each shard orders its files by the distances in that same reading, so no git read there either.
    const handed = JSON.parse(readFileSync(hand, 'utf8')) as { input: { ground: { distances: readonly { test: string; hops?: number }[] } } };
    const hops = await changeHops(root, { recording: 'coverage.va', times: new Map(), commit: head }, root, hand);
    if (typeof hops !== 'function') throw new Error(hops.unread);
    expect([NEAR, MID].map(hops)).toEqual([NEAR, MID].map((test) => handed.input.ground.distances.find((one) => one.test === test)?.hops));
    expect(hops(NEAR)).toBeTypeOf('number');
  });

  it('refuses to cut a leg from a reading made without `--at-distance`, naming the file', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head));
    writeFileSync(join(root, 'src/widget.ts'), WIDGET.replace("return 'a';", "return 'z';"));
    process.chdir(root);
    await indexOutput({ cwd: root });
    const hand = join(mkdtempSync(join(tmpdir(), 'va-select-hand-')), 'unit.json');
    await shardsOutput({ cwd: root, since: head, hand, format: 'json' });

    await expect(selectSuite({ root, atDistance: { from: 0, to: 2 }, reading: hand })).rejects.toThrow(`${hand}, was made without \`--at-distance\``);
  });

  it('refuses a reading it was handed and cannot read, naming the file', async () => {
    const { root, head } = checkout();
    await writeTestCoverage(testCoverageFile(root), snapshot(head));
    const reading = join(root, 'absent.json');

    await expect(selectSuite({ root, atDistance: { from: 0, to: 2 }, reading })).rejects.toThrow(reading);
  });
});

const WIDGET = ['export function widget(): string {', "  return 'a';", '}', ''].join('\n');
const CALLER = ["import { widget } from './widget';", 'export const caller = (): string => widget();', ''].join('\n');
/** Two functions: a test that did not run whole entered the first, and nothing entered the second. */
const SPARE = ['export function untouched(): string {', "  return 'a';", '}', 'export function spare(): string {', "  return 'b';", '}', ''].join('\n');
const PARTIAL = 'test/partial.test.ts';
const OUTER = ["import { caller } from './caller';", 'export const outer = (): string => caller();', ''].join('\n');

/** A widget, a caller of it and a caller of that, with one test at each distance and two more. */
function checkout(extra: Readonly<Record<string, string>> = {}): { root: string; head: string } {
  const root = mkdtempSync(join(tmpdir(), 'va-select-leg-'));
  const git = (args: readonly string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  const files: Record<string, string> = {
    'src/widget.ts': WIDGET,
    'src/caller.ts': CALLER,
    'src/outer.ts': OUTER,
    [NEAR]: "import { widget } from '../src/widget';\nwidget();\n",
    [MID]: "import { caller } from '../src/caller';\ncaller();\n",
    [FAR]: "import { outer } from '../src/outer';\nouter();\n",
    // Loads the widget by a path no import names, so no executed path is measured.
    [GHOST]: "await import(['..', 'src', 'widget'].join('/'));\n",
    [IDLE]: 'export {};\n',
    ...extra,
  };
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', 'the text these line numbers are coordinates in']);
  return { root, head: git(['rev-parse', 'HEAD']) };
}

/** One module whose every region ran under `testFiles`; `named` is a function spanning the whole text. */
function moduleOf(file: string, text: string, lines: number, testFiles: readonly string[], named?: string): TestCoverage['modules'][number] {
  const region = { source: true, startLine: 1, endLine: lines, testFiles: [...testFiles] };
  return {
    file,
    sourceDigest: digestString(text),
    instrumented: true,
    blocks: [
      { ...region, ordinal: 0, kind: 'module', digest: digestString(file), name: file, path: 'module' },
      ...(named === undefined
        ? []
        : [{ ...region, ordinal: 1, kind: 'function' as const, owner: 0, digest: digestString(named), name: named, path: named }]),
    ],
  };
}

function snapshot(commit: string): TestCoverage {
  return {
    version: 3,
    instrumentation: 'fixture',
    commit,
    tests: WHOLE.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: [
      moduleOf('src/widget.ts', WIDGET, 3, [FAR, GHOST, MID, NEAR], 'widget'),
      moduleOf('src/caller.ts', CALLER, 2, [FAR, MID]),
      moduleOf('src/outer.ts', OUTER, 2, [FAR]),
    ],
  };
}

/** `src/spare.ts`, as a run that skipped some of `PARTIAL`'s cases recorded it. */
function spareModule(): TestCoverage['modules'][number] {
  const block = { source: true, testFiles: [PARTIAL] };
  return {
    file: 'src/spare.ts',
    sourceDigest: digestString(SPARE),
    instrumented: true,
    blocks: [
      { ...block, ordinal: 0, kind: 'module', digest: digestString('src/spare.ts'), name: 'src/spare.ts', path: 'module', startLine: 1, endLine: 6 },
      { ...block, ordinal: 1, kind: 'function', owner: 0, digest: digestString('untouched'), name: 'untouched', path: 'untouched', startLine: 1, endLine: 3 },
      { ...block, ordinal: 2, kind: 'function', owner: 0, digest: digestString('spare'), name: 'spare', path: 'spare', startLine: 4, endLine: 6, testFiles: [] },
    ],
  };
}
