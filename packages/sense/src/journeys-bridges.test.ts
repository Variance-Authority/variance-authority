import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Relations } from '@variance-authority/core/relate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { coverageBridges } from './journeys-bridges.js';
import { journeysPath, prepareJourneys } from './journeys.js';
import { publishedSources, updateSourceIndex } from './published.js';
import { runGraphOf } from './taint/graph.js';
import { sourceIndexPath } from './source-index.js';
import { withCaseSections } from './test-selection/case-record.js';
import { CrossingSets } from './test-selection/crossing-sets.js';
import { encodeSetExecutionIndex } from './test-selection/execution-set-format.js';
import { encodeTestCoverage } from './test-selection/format.js';
import { testCoverageFile } from './test-selection/record-location.js';

/**
 * Files recorded calls fan into and out of, over journeys prepared from a real
 * index and a recording. Functions are written one after another below a file's
 * head, so a case is said by the functions it entered, and by the branches.
 */

let root: string;
let relations: Relations;

/** What a file declares: its head lines, its functions with the body of each and the cases that entered it, and its last lines. A function named `default` is written without a name. */
interface Source {
  readonly head?: readonly string[];
  readonly functions?: Readonly<Record<string, readonly [body: string, cases: readonly number[]]>>;
  readonly tail?: readonly string[];
  /** Branches of its functions, by line, and the cases that took each. */
  readonly branches?: readonly (readonly [startLine: number, endLine: number, cases: readonly number[]])[];
  /** Only other sources call it, under a name of their own. */
  readonly inner?: true;
}

function write(path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function textOf({ head = [], functions = {}, tail = [] }: Source): string {
  const written = Object.entries(functions).flatMap(([name, [body]]) => [`export function ${name}() {`, `  return ${body};`, '}']);
  return [...head, ...written, ...tail].join('\n') + '\n';
}

/** The test file, whose nth case calls the first function of each file that no other source calls and the case entered: a case is walked from its body. */
function testsOf(sources: Readonly<Record<string, Source>>, cases: readonly string[]): string {
  const called = Object.entries(sources).flatMap(([file, { functions = {}, inner }]) => {
    const [first] = Object.entries(functions);
    const reachedByOther = first !== undefined && Object.values(sources).some(({ functions: others = {} }) => Object.values(others).some(([body]) => body.includes(`${first[0]}()`)));
    return first === undefined || inner === true || reachedByOther ? [] : [{ from: `../${file.slice(0, -'.ts'.length)}`, name: first[0], cases: first[1][1] }];
  });
  return [
    "import { it } from 'vitest';",
    ...called.map(({ from, name }) => `import { ${name} } from '${from}';`),
    ...cases.flatMap((title, nth) => [`it('${title}', () => {`, ...called.filter((one) => one.cases.includes(nth)).map(({ name }) => `  ${name}();`), '});']),
  ].join('\n') + '\n';
}

/** The checkout the sources make, indexed, with one recorded case per name in `cases`, and its journeys prepared. */
async function recorded(sources: Readonly<Record<string, Source>>, cases: readonly string[]): Promise<void> {
  for (const [file, source] of Object.entries(sources)) write(file, textOf(source));
  write('test/all.test.ts', testsOf(sources, cases));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' });
  git('init', '--quiet');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-m', 'fixture');
  await updateSourceIndex(root);
  const { records, cache, uses } = await publishedSources(root, { ci: false, step: 'variance index' });
  relations = await runGraphOf(records, { root, cache, uses });

  const sets = new CrossingSets(cases.length);
  const region = (kind: string, name: string, startLine: number, endLine: number) => ({ kind, name, path: name, startLine, endLine, source: true });
  const index = encodeSetExecutionIndex({
    tests: cases.map((name) => ({ id: name, file: 'test/all.test.ts', name })),
    modules: Object.entries(sources).map(([file, { head = [], functions = {}, branches = [] }]) => {
      const named = Object.entries(functions);
      let line = head.length;
      const written = named.map(([name, [body]]) => {
        const start = line + 1;
        line += body.split('\n').length + 2;
        return region('function', name, start, line);
      });
      return {
        file,
        blocks: [
          region('module', '', 1, line),
          ...written,
          ...branches.map(([start, end]) => region('branch', 'if', start, end)),
        ],
        called: Uint32Array.of(sets.intern([]), ...named.map(([, [, entered]]) => sets.intern([...entered])), ...branches.map(([, , took]) => sets.intern([...took]))),
        loaded: Uint8Array.of(1, ...named.map(() => 0), ...branches.map(() => 0)),
      };
    }),
    sets: sets.pool(),
  });
  const at = testCoverageFile(root);
  mkdirSync(dirname(at), { recursive: true });
  const coverage = encodeTestCoverage({ version: 3, instrumentation: 'fixture', tests: [], modules: [], commit: git('rev-parse', 'HEAD').trim() });
  writeFileSync(at, withCaseSections(coverage, { index }));
  await prepareJourneys(root);
}

const bridges = () => coverageBridges(root, [{ recording: testCoverageFile(root) }], relations);

beforeEach(() => {
  process.env['XDG_CACHE_HOME'] = mkdtempSync(join(tmpdir(), 'va-bridges-cache-'));
  root = realpathSync(mkdtempSync(join(tmpdir(), 'va-bridges-')));
  write('package.json', JSON.stringify({ name: '@t/bridges', private: true }));
});

afterEach(() => {
  rmSync(process.env['XDG_CACHE_HOME']!, { recursive: true, force: true });
  rmSync(root, { recursive: true, force: true });
  delete process.env['XDG_CACHE_HOME'];
});

describe('files recorded calls fan into and out of', () => {
  it('names a barrel two files call through into two others, with the pairs crossed of the pairs possible', async () => {
    await recorded({
      'src/a.ts': { head: ["import { x } from './barrel';"], functions: { a: ['x()', [0]] } },
      'src/b.ts': { head: ["import { y } from './barrel';"], functions: { b: ['y()', [1]] } },
      'src/barrel.ts': { head: ["export { x } from './x';", "export { y } from './y';"] },
      'src/x.ts': { functions: { x: ['1', [0]] } },
      'src/y.ts': { functions: { y: ['2', [1]] } },
    }, ['a calls x', 'b calls y']);

    expect(await bridges()).toEqual({
      cases: 2, own: [], unseen: 0, missed: [],
      barrels: [{ file: 'src/barrel.ts', callers: 2, reached: 2, pairs: 2, cases: 2 }],
    });
  });

  it('names a file whose own functions two files call and which calls on into two others', async () => {
    await recorded({
      'src/a.ts': { head: ["import { first } from './middle';"], functions: { a: ['first()', [0]] } },
      'src/b.ts': { head: ["import { second } from './middle';"], functions: { b: ['second()', [1]] } },
      'src/middle.ts': {
        head: ["import { x } from './x';", "import { y } from './y';"],
        functions: { first: ['x()', [0]], second: ['y()', [1]] },
      },
      'src/x.ts': { functions: { x: ['1', [0]] } },
      'src/y.ts': { functions: { y: ['2', [1]] } },
    }, ['a calls first', 'b calls second']);

    expect(await bridges()).toEqual({
      cases: 2, barrels: [], unseen: 0, missed: [],
      own: [{ file: 'src/middle.ts', exports: ['first', 'second'], callers: 2, reached: 2, pairs: 2, cases: 2 }],
    });
  });

  it.each([['first', 0], ['last', 1]])('does not lend a case the call another was seen making, when that one ran %s', async (_, calls) => {
    const hands = 1 - calls;
    const names = ['', ''];
    names[calls] = 'a, for which middle calls x and y';
    names[hands] = 'b, for which middle only hands them over';
    await recorded({
      'src/a.ts': { head: ["import { middle } from './middle';"], functions: { a: ['middle()', [calls]] } },
      'src/b.ts': { head: ["import { middle } from './middle';"], functions: { b: ['middle()', [hands]] } },
      'src/middle.ts': {
        head: ["import { x } from './x';", "import { y } from './y';"],
        functions: { middle: ['how\n    ? [\n      x(), y(),\n    ]\n    : [\n      Promise.resolve().then(x), Promise.resolve().then(y),\n    ]', [0, 1]] },
        branches: [[5, 7, [calls]], [8, 10, [hands]]],
      },
      'src/x.ts': { functions: { x: ['1', [0, 1]] } },
      'src/y.ts': { functions: { y: ['2', [0, 1]] } },
    }, names);

    expect(await bridges()).toMatchObject({ own: [], barrels: [], unseen: 1 });
  });

  it('names the one value a file exports, and neither its types nor what it keeps to itself', async () => {
    await recorded({
      'src/a.ts': { head: ["import { only } from './middle';"], functions: { a: ['only()', [0]] } },
      'src/b.ts': { head: ["import { only } from './middle';"], functions: { b: ['only()', [1]] } },
      'src/middle.ts': {
        head: ["import { x } from './x';", "import { y } from './y';", 'export interface Options { deep: boolean }', 'export type Only = Options;', 'const kept = 0;'],
        functions: { only: ['x() + y() + kept', [0, 1]] },
      },
      'src/x.ts': { functions: { x: ['1', [0]] } },
      'src/y.ts': { functions: { y: ['2', [1]] } },
    }, ['a calls only', 'b calls only']);

    expect((await bridges()).own.map(({ file, exports }) => ({ file, exports }))).toEqual([{ file: 'src/middle.ts', exports: ['only'] }]);
  });

  it('names what a file exports under the names it exports, and no class it exports only as a type', async () => {
    await recorded({
      'src/a.ts': { head: ["import { first } from './middle';"], functions: { a: ['first()', [0]] } },
      'src/b.ts': { head: ["import { second } from './middle';"], functions: { b: ['second()', [1]] } },
      'src/middle.ts': {
        head: ["import { x } from './x';", "import { y } from './y';"],
        functions: { first: ['x()', [0]], second: ['y()', [1]] },
        tail: ['class Kept {}', 'export type { Kept };', 'function own() { return new Kept(); }', 'export { own as one, own as two };', "export { x } from './x';"],
      },
      'src/x.ts': { functions: { x: ['1', [0]] } },
      'src/y.ts': { functions: { y: ['2', [1]] } },
    }, ['a calls first', 'b calls second']);

    expect((await bridges()).own.map(({ exports }) => exports)).toEqual([['first', 'second', 'one', 'two']]);
  });

  it('does not name a hub many files call which calls on into one', async () => {
    await recorded({
      'src/a.ts': { head: ["import { hub } from './hub';"], functions: { a: ['hub()', [0]] } },
      'src/b.ts': { head: ["import { hub } from './hub';"], functions: { b: ['hub()', [1]] } },
      'src/hub.ts': { head: ["import { x } from './x';"], functions: { hub: ['x()', [0, 1]] } },
      'src/x.ts': { functions: { x: ['1', [0, 1]] } },
    }, ['a', 'b']);

    expect(await bridges()).toEqual({ cases: 2, own: [], barrels: [], unseen: 0, missed: [] });
  });

  it('counts, without naming it, a file two import and which imports two when no case called across it', async () => {
    await recorded({
      'src/a.ts': { head: ["import { wide } from './wide';"], functions: { a: ['wide()', [0]] } },
      'src/b.ts': { head: ["import { wide } from './wide';"], functions: { b: ['wide()', []] } },
      'src/wide.ts': { head: ["import { x } from './x';", "import { y } from './y';"], functions: { wide: ['x() + y()', []] } },
      'src/x.ts': { functions: { x: ['1', []] } },
      'src/y.ts': { functions: { y: ['2', []] } },
    }, ['a stops short']);

    expect(await bridges()).toEqual({ cases: 1, own: [], barrels: [], unseen: 1, missed: [] });
  });

  /** Two callers that import `x` and `y` through `src/barrel.ts`, declared in `x` and `y`. */
  const throughBarrel = (barrels: Readonly<Record<string, Source>>) =>
    recorded({
      'src/a.ts': { head: ["import { x } from './barrel';"], functions: { a: ['x()', [0]] } },
      'src/b.ts': { head: ["import { y } from './barrel';"], functions: { b: ['y()', [1]] } },
      ...barrels,
      'src/x.ts': { functions: { x: ['1', [0]] } },
      'src/y.ts': { functions: { y: ['2', [1]] } },
    }, ['a calls x', 'b calls y']);

  it('names every barrel a name was handed on through, by name or by `export *`', async () => {
    await throughBarrel({
      'src/barrel.ts': { head: ["export * from './inner';"] },
      'src/inner.ts': { head: ["export { x } from './x';", "export * from './y';"] },
    });

    expect((await bridges()).barrels.map(({ file, pairs }) => ({ file, pairs }))).toEqual([
      { file: 'src/barrel.ts', pairs: 2 },
      { file: 'src/inner.ts', pairs: 2 },
    ]);
  });

  it('names, of two barrels that re-export each other, the one the callers import', async () => {
    await throughBarrel({
      'src/barrel.ts': { head: ["export * from './inner';", "export { x } from './x';"] },
      'src/inner.ts': { head: ["export * from './barrel';", "export { y } from './y';"] },
    });

    expect((await bridges()).barrels.map(({ file, callers, reached }) => ({ file, callers, reached }))).toEqual([
      { file: 'src/barrel.ts', callers: 2, reached: 2 },
    ]);
  });

  it('names a barrel whose callers it re-exports too', async () => {
    await throughBarrel({
      'src/barrel.ts': { head: ["export * from './a';", "export * from './b';", "export * from './x';", "export * from './y';"] },
    });

    expect((await bridges()).barrels.map(({ file, callers, reached }) => ({ file, callers, reached }))).toEqual([
      { file: 'src/barrel.ts', callers: 2, reached: 2 },
    ]);
  });

  it('names a barrel for a function its file declares under another name', async () => {
    await recorded({
      'src/a.ts': { head: ["import { renamed } from './barrel';"], functions: { a: ['renamed()', [0]] } },
      'src/b.ts': { head: ["import { y } from './barrel';"], functions: { b: ['y()', [1]] } },
      'src/barrel.ts': { head: ["export { renamed } from './x';", "export { y } from './y';"] },
      'src/x.ts': { functions: { x: ['1', [0]] }, tail: ['export { x as renamed };'], inner: true },
      'src/y.ts': { functions: { y: ['2', [1]] } },
    }, ['a calls x', 'b calls y']);

    expect((await bridges()).barrels.map(({ file, pairs }) => ({ file, pairs }))).toEqual([{ file: 'src/barrel.ts', pairs: 2 }]);
  });

  it('names a barrel its callers import whole', async () => {
    await recorded({
      'src/a.ts': { head: ["import * as all from './barrel';"], functions: { a: ['all.x()', [0]] } },
      'src/b.ts': { head: ["import * as all from './barrel';"], functions: { b: ['all.y()', [1]] } },
      'src/barrel.ts': { head: ["export { x } from './x';", "export { y } from './y';"] },
      'src/x.ts': { functions: { x: ['1', [0]] } },
      'src/y.ts': { functions: { y: ['2', [1]] } },
    }, ['a calls x', 'b calls y']);

    expect((await bridges()).barrels.map(({ file, pairs }) => ({ file, pairs }))).toEqual([{ file: 'src/barrel.ts', pairs: 2 }]);
  });

  it('does not name a barrel for a call that went round it', async () => {
    // `a` imports the default of `x` through the barrel and never calls it; the `x` it calls comes through `named`.
    await recorded({
      'src/a.ts': { head: ["import { other } from './barrel';", "import { x } from './named';", 'export const kept = other;'], functions: { a: ['x()', [0]] } },
      'src/b.ts': { head: ["import { y } from './barrel';"], functions: { b: ['y()', [1]] } },
      'src/barrel.ts': { head: ["export { default as other } from './x';", "export { y } from './y';"] },
      'src/named.ts': { head: ["export { x } from './x';"] },
      'src/x.ts': { functions: { x: ['1', [0]] }, tail: ['export default function other() { return 3; }'] },
      'src/y.ts': { functions: { y: ['2', [1]] } },
    }, ['a calls x', 'b calls y']);

    expect(await bridges()).toMatchObject({ barrels: [], unseen: 1 });
  });

  it('puts the file with the wider narrow side first, and then the one more pairs crossed', async () => {
    const caller = (name: string, file: string, nth: number): Source => ({ head: [`import { ${name} } from './${file}';`], functions: { [`from${nth}`]: [`${name}()`, [nth]] } });
    const imports = ["import { x } from './x';", "import { y } from './y';", "import { z } from './z';"];
    await recorded({
      'src/a0.ts': caller('few', 'few', 0),
      'src/a1.ts': caller('few2', 'few', 1),
      'src/b2.ts': caller('more', 'more', 2),
      'src/b3.ts': caller('more', 'more', 3),
      'src/c4.ts': caller('wide', 'wide', 4),
      'src/c5.ts': caller('wide', 'wide', 5),
      'src/c6.ts': caller('wide', 'wide', 6),
      'src/few.ts': { head: imports.slice(0, 2), functions: { few: ['x()', [0]], few2: ['y()', [1]] } },
      'src/more.ts': { head: imports.slice(0, 2), functions: { more: ['x() + y()', [2, 3]] } },
      'src/wide.ts': { head: imports, functions: { wide: ['x() + y() + z()', [4, 5, 6]] } },
      'src/x.ts': { functions: { x: ['1', [0, 2, 3, 4, 5, 6]] } },
      'src/y.ts': { functions: { y: ['2', [1, 2, 3, 4, 5, 6]] } },
      'src/z.ts': { functions: { z: ['3', [4, 5, 6]] } },
    }, ['0', '1', '2', '3', '4', '5', '6']);

    expect((await bridges()).own.map(({ file, callers, reached, pairs }) => ({ file, callers, reached, pairs }))).toEqual([
      { file: 'src/wide.ts', callers: 3, reached: 3, pairs: 9 },
      { file: 'src/more.ts', callers: 2, reached: 2, pairs: 4 },
      { file: 'src/few.ts', callers: 2, reached: 2, pairs: 2 },
    ]);
  });

  it('names no file and says why when no journeys were prepared from the recording', async () => {
    await recorded({ 'src/a.ts': { functions: { a: ['1', [0]] } } }, ['a']);
    rmSync(journeysPath(sourceIndexPath(root)));
    const { own, barrels, missed } = await bridges();

    expect({ own, barrels }).toEqual({ own: [], barrels: [] });
    expect(missed).toEqual([{ reason: expect.any(String) as string }]);
  });

  it('names no file and says why when the recording selected is not the one the journeys were prepared from', async () => {
    await recorded({ 'src/a.ts': { functions: { a: ['1', [0]] } } }, ['a']);
    const selected = join(root, 'another-mainline.bin');
    writeFileSync(selected, encodeTestCoverage({ version: 3, instrumentation: 'another', tests: [], modules: [] }));

    const { own, barrels, missed } = await coverageBridges(root, [{ recording: selected }], relations);

    expect({ own, barrels }).toEqual({ own: [], barrels: [] });
    expect(missed).toEqual([{ reason: 'the recording changed after they were prepared' }]);
  });
});
