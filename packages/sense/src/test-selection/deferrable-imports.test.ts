import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { relationsOf } from '@variance-authority/core/relate';
import { updateSourceIndex } from '../published.js';
import { sourceTreeOf, type SourceTree } from '../source-tree.js';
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
  'src/lists.tsx': [
    "import { memo } from 'react';",
    "import { Table } from './table';",
    "import { Grid } from './grid';",
    "import './grid';",
    "import { Row } from './row';",
    'export const MemoTable = memo(Table);',
    'export const MemoGrid = memo(Grid);',
    'export const MemoRow = memo(Row);',
    'export { Table };',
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

/** What `src/lists.tsx` loads: the top level wraps each, and two are loaded whatever it wraps. */
const LISTS: typeof LOADED = { 'src/lists.tsx': [9, [A]], 'src/table.tsx': [70, [A]], 'src/grid.tsx': [60, [A]], 'src/row.tsx': [50, [A]] };

/** A record in which one case of every test file entered every module it loaded, and `prepared` ones ran the setup file first. */
function recordOf(modules: typeof LOADED, only: readonly string[] = [A, B], prepared = only, beside: readonly string[] = [SETUP]): Uint8Array {
  const block = (file: string) => ({ name: 'run', path: 'run', source: true, startLine: 1, endLine: 1, digest: `${file}#run` });
  const by = (tests: readonly string[]) => tests.filter((test) => only.includes(test));
  const rows = Object.entries(modules);
  return withCaseSections(encodeTestCoverage({
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: only.map((file) => ({ file, complete: true, preconditions: prepared.includes(file) ? beside.map((name) => ({ name, digest: name })) : [] })),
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

/** The imports, as the tree that sizes them and the relations that name them. */
async function graphOf(given: typeof EDGES, lazy: typeof EDGES = {}): Promise<Pick<DeferrableAsk, 'tree' | 'relations'>> {
  const under = (from: typeof EDGES, kind: 'imports' | 'dynamic') =>
    Object.entries(from).flatMap(([file, targets]) => targets.map((to) => [file, to, kind] as const));
  const edges = [...under(given, 'imports'), ...under(lazy, 'dynamic')];
  const file = (name: string) => ({ kind: 'file', name }) as const;
  return { tree: await treeOf(edges), relations: relationsOf({ relations: edges.map(([from, to, kind]) => ({ from: file(from), to: file(to), kind })) }) };
}

/** The tree of a checkout whose files hold these imports and nothing else. */
async function treeOf(edges: readonly (readonly [from: string, to: string, kind: 'imports' | 'dynamic'])[]): Promise<SourceTree> {
  const checkout = await mkdtemp(join(drawn, 'checkout-'));
  const text = new Map(edges.flatMap(([from, to]) => [[from, ''], [to, '']] as const));
  for (const [from, to, kind] of edges) {
    const said = `'./${posix.relative(posix.dirname(from), to)}'`;
    text.set(from, `${text.get(from)}${kind === 'dynamic' ? `import(${said})` : `import ${said}`};\n`);
  }
  for (const [file, imports] of text) {
    await mkdir(dirname(join(checkout, file)), { recursive: true });
    await writeFile(join(checkout, file), imports);
  }
  for (const args of [['init', '--quiet'], ['add', '.']]) execFileSync('git', args, { cwd: checkout });
  const index = join(checkout, 'source-index.bin');
  await updateSourceIndex(checkout, { index });
  return (await sourceTreeOf(checkout, index))!;
}

let root: string;
let drawn: string;
let graph: Awaited<ReturnType<typeof graphOf>>;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'variance-deferrable-'));
  drawn = await mkdtemp(join(tmpdir(), 'variance-deferrable-tree-'));
  graph = await graphOf(EDGES);
  for (const [file, text] of [...[...Object.keys(LOADED), ...Object.keys(CONTEXT), ...Object.keys(LISTS)].map((file) => [file, 'export const one = 1;\n'] as const), ...Object.entries(TEXT)]) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  }
});

afterAll(() => Promise.all([root, drawn].map((path) => rm(path, { recursive: true, force: true }))));

const ask = (given: Partial<DeferrableAsk> = {}) =>
  deferrableImports(root, { records: [recordOf(LOADED)], ...graph, limit: 20, ...given });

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

  it('leaves out an import the top level uses when the file also re-exports it, or imports it for its effect', async () => {
    const graph = await graphOf({ [A]: ['src/lists.tsx'], 'src/lists.tsx': ['src/table.tsx', 'src/grid.tsx', 'src/row.tsx'] });

    expect(ask({ records: [recordOf(LISTS, [A])], ...graph }).imports.map(({ imported }) => imported)).toEqual(['src/row.tsx']);
  });

  it('counts a test file two suites ran once, and the more code of the two', () => {
    const chart = ask({ records: [[B], [A], [A]].map((only) => recordOf(LOADED, only)) }).imports[0];

    expect(chart).toMatchObject({ imported: 'src/chart.tsx', lines: 550, modules: 3, testFiles: 2 });
  });

  it('names a top-level `new`, and an import whose name a parameter of some function hides', async () => {
    const graph = await graphOf({ [A]: ['src/context.tsx'], 'src/context.tsx': ['src/theme.tsx', 'src/registry.tsx'] });

    expect(ask({ records: [recordOf(CONTEXT, [A])], ...graph }).imports.map(({ imported, uses }) => [imported, uses])).toEqual([
      ['src/theme.tsx', [{ name: 'theme', line: 4 }]],
      ['src/registry.tsx', [{ name: 'Registry', line: 6 }]],
    ]);
  });

  it('leaves what a setup file loads out of the test files that run it alone', async () => {
    const graph = await graphOf({ ...EDGES, [SETUP]: ['src/chart.tsx'] });
    const chart = (prepared: string[]) => ask({ records: [recordOf(LOADED, [A, B], prepared)], ...graph }).imports.find(({ imported }) => imported === 'src/chart.tsx');

    expect(chart([B])).toMatchObject({ testFiles: 1 });
    expect(chart([A, B])).toBeUndefined();
  });

  it('takes neither the config of the runner nor what it imports for a setup file', async () => {
    const [config, helper] = ['vitest.config.ts', 'build/alias.ts'];
    const graph = await graphOf({ ...EDGES, [config]: [helper], [helper]: ['src/chart.tsx'] });
    const { imports } = ask({ records: [recordOf(LOADED, [A, B], [A, B], [SETUP, config, helper])], ...graph });

    expect(imports[0]).toMatchObject({ imported: 'src/chart.tsx', lines: 550, testFiles: 2 });
  });

  it('names nothing an `import()` already defers, nor what a test file imports itself', async () => {
    const { 'src/routes.tsx': all, ...rest } = EDGES;
    const lazy = ask(await graphOf({ ...rest, 'src/routes.tsx': all!.filter((file) => file !== 'src/chart.tsx') }, { 'src/routes.tsx': ['src/chart.tsx'] }));
    const direct = ask(await graphOf({ ...EDGES, [A]: ['src/routes.tsx', 'src/chart.tsx'], [B]: ['src/routes.tsx', 'src/chart.tsx'] }));

    for (const { imports } of [lazy, direct]) expect(imports.map(({ imported }) => imported)).toEqual(['src/editor.tsx', 'src/icon.tsx']);
  });

  it('names only the files in scope, and an importer it could not read', async () => {
    expect(ask({ scope: new Set(['src/chart.tsx']) }).imports).toEqual([]);

    const gone = ask(await graphOf({ [A]: ['src/gone.tsx'], 'src/gone.tsx': ['src/chart.tsx'] }));
    expect(gone).toEqual({ imports: [], more: false, unread: [{ file: 'src/gone.tsx', why: expect.any(String) }] });
  });
});
