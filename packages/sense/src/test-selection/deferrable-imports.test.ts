import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relationsOf, type Relation, type Relations } from '@variance-authority/core/relate';
import { withCaseSections } from './case-record.js';
import { deferrableImports, type DeferrableAsk } from './deferrable-imports.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';
import { encodeTestCoverage } from './format.js';

const [A, B, SETUP] = ['test/a.test.tsx', 'test/b.test.tsx', 'test/setup.ts'];

/** What each file holds. An import of `./x` lands on `src/x.tsx`. */
const TEXT: Readonly<Record<string, string>> = {
  'src/routes.tsx': [
    "import { memo, useState } from 'react';",
    "import { Chart } from './chart';",
    "import { Editor } from './editor';",
    "import { Dialog } from './dialog';",
    "import { Both } from './both';",
    "import { Icon } from './icon';",
    "import './effect';",
    "import { Passed } from './passed';",
    'export const MemoChart = memo(Chart);',
    "export const routes = [{ path: '/edit', component: Editor }];",
    'export const Page = memo(function Page() {',
    '  const [open] = useState(false);',
    '  return open ? <Dialog /> : <Both />;',
    '});',
    'export const Wrapped = memo(Both);',
    'const icon = <Icon />;',
    'const again = <Icon size={2} />;',
    'export const Bar = () => <nav>{icon}{again}</nav>;',
    'export { Passed };',
  ].join('\n'),
  'src/context.tsx': [
    "import { createContext } from 'react';",
    "import { theme } from './theme';",
    "import { Registry } from './registry';",
    'export const Theme = createContext(theme);',
    'export const Label = ({ theme }) => <b style={theme} />;',
    'export const registry = new Registry();',
  ].join('\n'),
};

const EDGES: Readonly<Record<string, readonly string[]>> = {
  [A]: ['src/routes.tsx'],
  [B]: ['src/routes.tsx'],
  [SETUP]: ['src/polyfill.tsx'],
  'src/routes.tsx': ['chart', 'editor', 'dialog', 'both', 'icon', 'effect', 'passed'].map((name) => `src/${name}.tsx`),
  'src/chart.tsx': ['src/canvas.tsx', 'src/shared.tsx', 'src/polyfill.tsx'],
  'src/canvas.tsx': ['src/scale.tsx'],
  'src/scale.tsx': ['src/canvas.tsx'],
  'src/editor.tsx': ['src/shared.tsx'],
};

/** Lines each module holds, and the test files that loaded it; every other test file that reaches it mocked it. */
const LOADED: Readonly<Record<string, readonly [lines: number, by: readonly string[]]>> = {
  'src/routes.tsx': [19, [A, B]],
  'src/chart.tsx': [100, [A, B]],
  'src/canvas.tsx': [400, [A]],
  'src/scale.tsx': [50, [A]],
  'src/shared.tsx': [1000, [A, B]],
  'src/polyfill.tsx': [3000, [A, B]],
  'src/editor.tsx': [200, [A, B]],
  'src/dialog.tsx': [900, [A, B]],
  'src/both.tsx': [900, [A, B]],
  'src/effect.tsx': [900, [A, B]],
  'src/passed.tsx': [900, [A, B]],
  'src/icon.tsx': [5, [A, B]],
};

/** What `src/context.tsx` loads, asked about on its own. */
const CONTEXT: typeof LOADED = { 'src/context.tsx': [6, [A]], 'src/theme.tsx': [70, [A]], 'src/registry.tsx': [30, [A]] };

/** A record in which one case of every test file entered every module it loaded. */
function recordOf(modules: typeof LOADED, only: readonly string[] = [A, B]): Uint8Array {
  const block = (file: string) => ({ name: 'run', path: 'run', source: true, startLine: 1, endLine: 1, digest: `${file}#run` });
  const by = (tests: readonly string[]) => tests.filter((test) => only.includes(test));
  const rows = Object.entries(modules);
  return withCaseSections(encodeTestCoverage({
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: only.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: rows.map(([file, [lines, tests]]) => ({
      file, sourceDigest: file, instrumented: true,
      blocks: [
        { ordinal: 0, kind: 'module', digest: `${file}#root`, name: '', path: '', source: true, testFiles: by(tests), loadedBy: by(tests), startLine: 1, endLine: lines },
        { ordinal: 1, kind: 'function', owner: 0, testFiles: by(tests), ...block(file) },
      ],
    })),
  }), {
    index: encodeAsSetExecutionIndex({
      tests: only.map((file) => ({ id: file, file, name: 'one', stopped: false })),
      modules: rows.map(([file, [, tests]]) => ({
        file, blocks: [{ kind: 'function', ...block(file), crossings: by(tests).map((test) => ({ test: only.indexOf(test), distance: 0 })) }],
      })),
    }),
  });
}

function graphOf(edges: typeof EDGES, lazy: typeof EDGES = {}): Relations {
  const file = (name: string) => ({ kind: 'file', name }) as const;
  const under = (given: typeof EDGES, kind: Relation['kind']) =>
    Object.entries(given).flatMap(([from, targets]) => targets.map((to): Relation => ({ from: file(from), to: file(to), kind })));
  return relationsOf({ relations: [...under(edges, 'imports'), ...under(lazy, 'dynamic')] });
}

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'variance-deferrable-'));
  for (const [file, text] of [...[...Object.keys(LOADED), ...Object.keys(CONTEXT)].map((file) => [file, 'export const one = 1;\n'] as const), ...Object.entries(TEXT)]) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  }
});

afterAll(() => rm(root, { recursive: true, force: true }));

const ask = (given: Partial<DeferrableAsk> = {}) =>
  deferrableImports(root, { records: [{ record: recordOf(LOADED), harness: [SETUP] }], relations: graphOf(EDGES), limit: 20, ...given });

describe('deferrableImports', () => {
  it('names an import only the top level uses, the most code first, though a case entered what it imports', () => {
    expect(ask()).toEqual({
      imports: [
        // `canvas` and `scale` come with the chart, and one test file mocked them. What the editor shares, and what the setup loads, are left out.
        { file: 'src/routes.tsx', imported: 'src/chart.tsx', uses: [{ name: 'Chart', line: 9 }], lines: 550, modules: 3, testFiles: 2 },
        { file: 'src/routes.tsx', imported: 'src/editor.tsx', uses: [{ name: 'Editor', line: 10 }], lines: 200, modules: 1, testFiles: 2 },
        { file: 'src/routes.tsx', imported: 'src/icon.tsx', uses: [{ name: 'Icon', line: 16 }, { name: 'Icon', line: 17 }], lines: 5, modules: 1, testFiles: 2 },
      ],
      more: false,
      unread: [],
    });
  });

  it('stops at the number asked for, and says when a smaller one was left out', () => {
    const names = (limit: number) => { const { imports, more } = ask({ limit }); return { named: imports.map(({ imported }) => imported), more }; };

    expect(names(2)).toEqual({ named: ['src/chart.tsx', 'src/editor.tsx'], more: true });
    expect(names(3)).toEqual({ named: ['src/chart.tsx', 'src/editor.tsx', 'src/icon.tsx'], more: false });
  });

  it('leaves out an import a function uses too, one used for its effect, and one the file hands on', () => {
    const named = ask().imports.map(({ imported }) => imported);

    for (const name of ['dialog', 'both', 'effect', 'passed']) expect(named).not.toContain(`src/${name}.tsx`);
  });

  it('counts a test file two suites ran once, and the more code of the two', () => {
    const chart = ask({ records: [[B], [A], [A]].map((only) => ({ record: recordOf(LOADED, only), harness: [SETUP] })) }).imports[0];

    expect(chart).toMatchObject({ imported: 'src/chart.tsx', lines: 550, modules: 3, testFiles: 2 });
  });

  it('names a top-level `new`, and an import whose name a parameter of some function hides', () => {
    const relations = graphOf({ [A]: ['src/context.tsx'], 'src/context.tsx': ['src/theme.tsx', 'src/registry.tsx'] });

    expect(ask({ records: [{ record: recordOf(CONTEXT, [A]), harness: [] }], relations }).imports.map(({ imported, uses }) => [imported, uses])).toEqual([
      ['src/theme.tsx', [{ name: 'theme', line: 4 }]],
      ['src/registry.tsx', [{ name: 'Registry', line: 6 }]],
    ]);
  });

  it('leaves what one suite sets up out of that suite alone', () => {
    const relations = graphOf({ ...EDGES, [SETUP]: ['src/chart.tsx'] });
    const [a, b] = [[A], [B]].map((only) => recordOf(LOADED, only));
    const chart = (records: DeferrableAsk['records']) => ask({ records, relations }).imports.find(({ imported }) => imported === 'src/chart.tsx');

    expect(chart([{ record: a!, harness: [] }, { record: b!, harness: [SETUP] }])).toMatchObject({ testFiles: 1 });
    expect(chart([{ record: a!, harness: [SETUP] }, { record: b!, harness: [SETUP] }])).toBeUndefined();
  });

  it('names nothing an `import()` already defers, nor what a test file imports itself', () => {
    const { 'src/routes.tsx': all, ...rest } = EDGES;
    const lazy = ask({ relations: graphOf({ ...rest, 'src/routes.tsx': all!.filter((file) => file !== 'src/chart.tsx') }, { 'src/routes.tsx': ['src/chart.tsx'] }) });
    const direct = ask({ relations: graphOf({ ...EDGES, [A]: ['src/routes.tsx', 'src/chart.tsx'], [B]: ['src/routes.tsx', 'src/chart.tsx'] }) });

    for (const { imports } of [lazy, direct]) expect(imports.map(({ imported }) => imported)).toEqual(['src/editor.tsx', 'src/icon.tsx']);
  });

  it('names only the files in scope, and an importer it could not read', () => {
    expect(ask({ scope: new Set(['src/chart.tsx']) }).imports).toEqual([]);

    const gone = ask({ relations: graphOf({ [A]: ['src/gone.tsx'], 'src/gone.tsx': ['src/chart.tsx'] }) });
    expect(gone).toEqual({ imports: [], more: false, unread: [{ file: 'src/gone.tsx', why: expect.any(String) }] });
  });
});
