import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { distillScope, formatScopeDistillation } from './index.js';
import type { SourceTree } from '@variance-authority/sense/source-index';
import { treeOf } from '../../sense/src/test-support/tree-of.js';
import { scopeRecord as record, type ScopeModule as Module } from './record.fixture.js';

const A = 'packages/app/test/a.test.ts';
const B = 'packages/app/test/b.test.ts';
const C = 'packages/lib/test/c.test.ts';

describe('the packages a scope\'s imports cross between', async () => {
  const made: string[] = [];
  afterAll(() => { for (const root of made) rmSync(root, { recursive: true, force: true }); });

  /** A checkout whose only files are a manifest in each of `packages`. */
  function checkout(...packages: readonly string[]): string {
    const root = mkdtempSync(join(tmpdir(), 'va-distill-pairs-'));
    made.push(root);
    for (const name of packages) {
      mkdirSync(join(root, name), { recursive: true });
      writeFileSync(join(root, name, 'package.json'), JSON.stringify({ name: name === '' ? 'root' : name }));
    }
    return root;
  }
  const PACKAGES = ['packages/app', 'packages/lib', 'packages/ui'];

  // `app` reaches into `lib` twice, `lib` into `ui` once, and `app` keeps one import to itself.
  const modules = {
    'packages/app/src/a.ts': { by: [A], enteredBy: [A] },
    'packages/app/src/b.ts': { by: [B], enteredBy: [B] },
    'packages/app/src/heavy.ts': { by: [A], lines: 900 },
    'packages/lib/src/c.ts': { by: [C], enteredBy: [C] },
    'packages/lib/src/format.ts': { by: [A], lines: 50 },
    'packages/lib/src/parse.ts': { by: [A, B], lines: 100 },
    'packages/ui/src/chart.ts': { by: [C], lines: 220 },
  };
  const edges = await treeOf({
    [A]: ['packages/app/src/a.ts'],
    [B]: ['packages/app/src/b.ts'],
    [C]: ['packages/lib/src/c.ts'],
    'packages/app/src/a.ts': ['packages/app/src/heavy.ts', 'packages/lib/src/format.ts', 'packages/lib/src/parse.ts'],
    'packages/app/src/b.ts': ['packages/lib/src/parse.ts'],
    'packages/lib/src/c.ts': ['packages/ui/src/chart.ts'],
  });
  const pairsOf = (given: Readonly<Record<string, Module>>, tree: SourceTree, root = checkout(...PACKAGES)) =>
    distillScope({ records: [record(given)], tree, root }).pairs;

  it('ranks the pairs by what they load for nothing, each with its test files and its heaviest import', () => {
    expect(pairsOf(modules, edges)).toEqual([
      {
        importer: 'packages/app', imported: 'packages/lib', lines: 250, files: 2,
        heaviest: { importer: 'packages/app/src/a.ts', imported: 'packages/lib/src/parse.ts', lines: 100 },
      },
      {
        importer: 'packages/lib', imported: 'packages/ui', lines: 220, files: 1,
        heaviest: { importer: 'packages/lib/src/c.ts', imported: 'packages/ui/src/chart.ts', lines: 220 },
      },
    ]);
  });

  it('counts a crossing behind an unused import inside one package, and not that package\'s own lines', async () => {
    // `a` loads its package's index; two files behind it import `lib`, which brings `ui` in, and `lib` closes a cycle.
    const given = {
      'packages/app/src/a.ts': { by: [A], enteredBy: [A] },
      'packages/app/src/index.ts': { by: [A], lines: 10 },
      'packages/app/src/plan.ts': { by: [A], lines: 20 },
      'packages/app/src/gate.ts': { by: [A], lines: 30 },
      'packages/lib/src/one.ts': { by: [A], lines: 400 },
      'packages/lib/src/two.ts': { by: [A], lines: 500 },
      'packages/ui/src/chart.ts': { by: [A], lines: 60 },
    };
    const tree = await treeOf({
      [A]: ['packages/app/src/a.ts'],
      'packages/app/src/a.ts': ['packages/app/src/index.ts'],
      'packages/app/src/index.ts': ['packages/app/src/plan.ts', 'packages/app/src/gate.ts'],
      'packages/app/src/plan.ts': ['packages/lib/src/one.ts'],
      'packages/app/src/gate.ts': ['packages/lib/src/two.ts'],
      'packages/lib/src/one.ts': ['packages/lib/src/two.ts'],
      'packages/lib/src/two.ts': ['packages/lib/src/one.ts', 'packages/ui/src/chart.ts'],
    });

    expect(pairsOf(given, tree)).toEqual([{
      importer: 'packages/app', imported: 'packages/lib', lines: 960, files: 1,
      heaviest: { importer: 'packages/app/src/a.ts', imported: 'packages/app/src/index.ts', lines: 960 },
    }]);
  });

  it('puts code two packages bring in under neither, and keeps what each brings in alone', async () => {
    const given = {
      'packages/app/src/a.ts': { by: [A], enteredBy: [A] },
      'packages/app/src/index.ts': { by: [A], lines: 10 },
      'packages/lib/src/one.ts': { by: [A], lines: 400 },
      'packages/ui/src/chart.ts': { by: [A], lines: 60 },
    };
    const tree = await treeOf({
      [A]: ['packages/app/src/a.ts'],
      'packages/app/src/a.ts': ['packages/app/src/index.ts'],
      'packages/app/src/index.ts': ['packages/lib/src/one.ts', 'packages/ui/src/chart.ts'],
      'packages/lib/src/one.ts': ['packages/ui/src/chart.ts'],
    });

    expect(pairsOf(given, tree)?.map(({ importer, imported, lines }) => [importer, imported, lines]))
      .toEqual([['packages/app', 'packages/lib', 400]]);
  });

  it('counts what is behind a file the other package imports back', async () => {
    // Both ways to `two` enter `lib` first; `plan` itself is loaded from its own package too.
    const given = {
      'packages/app/src/a.ts': { by: [A], enteredBy: [A] },
      'packages/app/src/index.ts': { by: [A], lines: 30 },
      'packages/app/src/plan.ts': { by: [A], lines: 20 },
      'packages/lib/src/one.ts': { by: [A], lines: 10 },
      'packages/lib/src/two.ts': { by: [A], lines: 500 },
    };
    const tree = await treeOf({
      [A]: ['packages/app/src/a.ts'],
      'packages/app/src/a.ts': ['packages/app/src/index.ts'],
      'packages/app/src/index.ts': ['packages/app/src/plan.ts', 'packages/lib/src/one.ts'],
      'packages/lib/src/one.ts': ['packages/app/src/plan.ts'],
      'packages/app/src/plan.ts': ['packages/lib/src/two.ts'],
    });

    expect(pairsOf(given, tree)?.map(({ importer, imported, lines }) => [importer, imported, lines]))
      .toEqual([['packages/app', 'packages/lib', 510]]);
  });

  it('counts a test file two suites record once', () => {
    const { pairs } = distillScope({ records: [record(modules), record(modules)], tree: edges, root: checkout(...PACKAGES) });

    expect(pairs?.map(({ lines, files }) => [lines, files])).toEqual([[500, 2], [440, 1]]);
  });

  it('prints the pairs under the imports, and says whose figure it is', () => {
    const text = formatScopeDistillation(distillScope({ records: [record(modules)], tree: edges, root: checkout(...PACKAGES) }));

    expect(text).toContain([
      'Between packages, what those imports bring in from one other package: 2 pair(s), 470 line(s).',
      '  packages/app from packages/lib: 250 line(s) in 2 test file(s), most behind packages/app/src/a.ts imports packages/lib/src/parse.ts',
      '  packages/lib from packages/ui: 220 line(s) in 1 test file(s), most behind packages/lib/src/c.ts imports packages/ui/src/chart.ts',
      'These are the lines these tests do without; the product may still need them when it runs.',
    ].join('\n'));
  });

  it('puts a file in no package in no pair', () => {
    expect(pairsOf(modules, edges, checkout('packages/app', 'packages/lib'))?.map(({ importer, imported }) => [importer, imported]))
      .toEqual([['packages/app', 'packages/lib']]);
  });

  it('says nothing of pairs when every import stays inside one package', () => {
    const result = distillScope({ records: [record(modules)], tree: edges, root: checkout('') });

    expect(result.pairs).toEqual([]);
    expect(distillScope({ records: [record(modules)], tree: edges })).not.toHaveProperty('pairs');
    expect(formatScopeDistillation(result)).not.toContain('Between packages');
  });
});
