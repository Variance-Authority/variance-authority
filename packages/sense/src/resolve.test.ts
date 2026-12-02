import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { native } from './addon.js';
import { realPath, resolveTo, resolversFor } from './resolve.js';
import { scanRelations } from './test-support/scan.js';

/**
 * Which project a file belongs to, decided from the file rather than the
 * directory it sits in.
 *
 * A specifier is resolved against a `tsconfig`, and which config that is has to
 * be found without anyone naming it. Both halves below are about getting that
 * wrong quietly: a scan that never finds the config reports the alias as
 * unresolved, and a scan that finds the wrong one reports a confident edge to a
 * real file the specifier does not name. Only the first of those is counted
 * anywhere, which is why the second is tested against a resolver with an empty
 * memo — the only ground truth available.
 */

describe('runtime and compiler requests from the same file', () => {
  it('keeps arbitrary-extension declarations on type edges and compound implementations on runtime edges', async () => {
    const root = realPath(await mkdtemp(join(tmpdir(), 'variance-arbitrary-declaration-')));
    try {
      await write(root, 'package.json', JSON.stringify({ imports: {
        '#sheet': { source: './sheet.d.css.ts', import: './runtime.js' },
        '#button': { source: './button.d.css.mts', import: './runtime.js' },
      } }));
      await write(root, 'sheet.d.css.ts', 'export interface Sheet {}');
      await write(root, 'button.d.css.mts', 'export const button = 1;');
      await write(root, 'types/.d.css.ts', "import '../runtime.js';");
      await write(root, 'runtime.js', 'export const sheet = 1;');
      await symlink('runtime.js', join(root, 'runtime.d.css.ts'));
      const file = 'folder.d.styles/entry.ts';
      await write(root, file, "import '#sheet'; import type { Sheet } from '#sheet'; import '#button'; import '../sheet.d.css.ts';");
      const records = await scanRelations({ root, dirs: ['folder.d.styles', 'types'] });
      expect.soft(records.find((row) => row.file === file)?.edges).toEqual([
        { to: 'button.d.css.mts', kind: 'imports' }, { to: 'runtime.js', kind: 'imports' }, { to: 'sheet.d.css.ts', kind: 'type' },
      ]);
      const resolve = (from: string, request: string) => resolveTo({ root, from: join(root, from), request, resolvers: resolversFor({}) });
      expect.soft(resolve(file, '#sheet')).toBe('runtime.js');
      expect.soft(resolve(file, '#button')).toBe('button.d.css.mts');
      expect.soft(resolve(file, '../sheet.d.css.ts')).toBeUndefined();
      expect.soft(resolve(file, '../runtime.d.css.ts')).toBe('runtime.js');
      expect.soft(resolve(file, '../Runtime.d.css.ts')).toBeUndefined();
      expect.soft(resolve('sheet.d.css.ts', './runtime.js')).toBeUndefined();
      expect.soft(records.find((row) => row.file === 'types/.d.css.ts')?.edges).toEqual([{ to: 'runtime.js', kind: 'type' }]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps an invalid active export unresolved even when a root condition offers a file', async () => {
    const root = realPath(await mkdtemp(join(tmpdir(), 'variance-invalid-export-')));
    try {
      await write(root, 'package.json', JSON.stringify({ name: 'fixture', exports: {
        '.': { workspace: './good.js', import: '../invalid.js', default: './good.js' },
        './invalid': ['../invalid.js', { workspace: './good.js' }],
        './fallback': ['../invalid.js', './good.js'],
      } }));
      await write(root, 'tsconfig.json', '{"compilerOptions":{"customConditions":["workspace"]}}');
      await write(root, 'src/a.ts', "import 'fixture';");
      await write(root, 'good.js', 'export {};');
      const records = await scanRelations({ root, dirs: ['src'] });
      expect.soft(records.find((row) => row.file === 'src/a.ts')?.edges).toBeUndefined();
      expect(resolveTo({ root, resolvers: resolversFor({}), from: join(root, 'src/a.ts'), request: 'fixture' })).toBeUndefined();
      expect(native()!.resolveSources!(root, 'src/a.ts', ['fixture/fallback', 'fixture/invalid'])).toEqual(['good.js', '']);
      for (const tsconfig of [false, join(root, 'tsconfig.json')] as const) {
        const options = { tsconfig, conditionNames: ['import'] };
        const configured = await scanRelations({ root, dirs: ['src'], ...options });
        expect.soft(configured.find((row) => row.file === 'src/a.ts')?.edges).toBeUndefined();
        expect.soft(resolveTo({ root, resolvers: resolversFor(options), from: join(root, 'src/a.ts'), request: 'fixture' })).toBeUndefined();
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps a package import that resolves to a builtin out of runtime file edges', async () => {
    const root = realPath(await mkdtemp(join(tmpdir(), 'variance-builtin-')));
    try {
      await write(root, 'package.json', JSON.stringify({ imports: { '#dep': { workspace: './local.js', import: 'fs', default: './local.js' } } }));
      await write(root, 'tsconfig.json', '{"compilerOptions":{"customConditions":["workspace"]}}');
      await write(root, 'src/a.ts', "import '#dep';");
      await write(root, 'local.js', 'export {};');
      const records = await scanRelations({ root, dirs: ['src'] });
      expect.soft(records.find((row) => row.file === 'src/a.ts')?.edges).toBeUndefined();
      expect(resolveTo({ root, resolvers: resolversFor({}), from: join(root, 'src/a.ts'), request: '#dep' })).toBeUndefined();
      const configured = resolversFor({ tsconfig: join(root, 'tsconfig.json'), conditionNames: ['import'] });
      expect(resolveTo({ root, resolvers: configured, from: join(root, 'src/a.ts'), request: '#dep' })).toBeUndefined();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps ordinary runtime targets and uses an inherited root path on a package miss', async () => {
    const root = realPath(await mkdtemp(join(tmpdir(), 'variance-runtime-imports-')));
    try {
      await write(root, 'package.json', JSON.stringify({ name: 'fixture', imports: { '#dep': './runtime/impl.js', '#both': './runtime/impl.js' }, exports: {
        './dual': { source: './types/boundary.d.mts', import: './runtime/impl.js' },
        './types': './types/boundary.d.cts',
      } }));
      await write(root, 'tsconfig.json', '{ "extends": "./tsconfig.base.json" }');
      await write(root, 'tsconfig.base.json', JSON.stringify({ compilerOptions: { verbatimModuleSyntax: true, paths: {
        '#dep': ['./types/boundary.d.ts'], external: ['./types/local.ts'], only: ['./types/local.ts'], '#both': ['./types/local.ts'],
      } } }));
      await write(root, 'node_modules/external/package.json', '{"name":"external","main":"./index.js"}');
      await write(root, 'node_modules/external/index.js', 'module.exports = 1;');
      await write(root, 'runtime/impl.js', 'export const value = 1;');
      await write(root, 'types/boundary.d.ts', "export { value } from './local'; export interface B {}");
      await write(root, 'types/boundary.d.mts', "export * from './local';");
      await write(root, 'types/boundary.d.cts', "import './local';");
      await write(root, 'types/local.ts', 'export const value = 2;');
      await write(root, 'src/a.ts', "import '#dep'; import 'external'; import 'only'; import type { B } from '#dep'; export type { B };");
      await write(root, 'src/type-first.ts', "import type { B } from '#dep'; import '#dep'; export type Kept = B;");
      await write(root, 'src/runtime-first.ts', "import '#dep'; import type { B } from '#dep'; export type Kept = B;");
      await write(root, 'src/inline-type.ts', "import { type B } from '#dep'; export type Kept = B;");
      await write(root, 'src/type-require.cts', "import type API = require('#dep'); export type Kept = API.B;");
      await write(root, 'src/mixed.ts', "import { value, type B } from '#dep'; export const kept: B = value;");
      await write(root, 'src/mixed-barrel.ts', "export { value, type B } from '#dep';");
      await write(root, 'src/missing.ts', "import { value, type B } from './missing-provider';");
      await write(root, 'src/explicit.ts', "import '../types/boundary.d.ts'; export * from '../types/boundary.d.mts'; import('fixture/types');");
      await write(root, 'src/dual.ts', "export * from 'fixture/dual';");
      await write(root, 'src/both.ts', "export * from '#both';");
      await write(root, 'src/reexport-type.ts', "export type { B } from '#dep';");
      const records = await scanRelations({ root, dirs: ['src', 'types'] });
      expect.soft(records.find((row) => row.file === 'src/a.ts')?.edges).toEqual([
        { to: 'runtime/impl.js', kind: 'imports' }, { to: 'types/boundary.d.ts', kind: 'type' },
        { to: 'types/local.ts', kind: 'imports' },
      ]);
      expect.soft(records.find((row) => row.file === 'src/a.ts')?.packages).toContainEqual({ to: 'external', kind: 'imports' });
      for (const file of ['src/type-first.ts', 'src/runtime-first.ts', 'src/inline-type.ts', 'src/mixed.ts']) {
        expect.soft(records.find((row) => row.file === file)?.edges, file).toEqual([
          { to: 'runtime/impl.js', kind: 'imports' }, { to: 'types/boundary.d.ts', kind: 'type' },
        ]);
      }
      expect.soft(records.find((row) => row.file === 'src/dual.ts')?.edges).toEqual([{ to: 'runtime/impl.js', kind: 'reexports' }]);
      expect.soft(records.find((row) => row.file === 'src/explicit.ts')?.edges).toBeUndefined();
      expect.soft(records.find((row) => row.file === 'src/both.ts')?.edges).toEqual([{ to: 'runtime/impl.js', kind: 'reexports' }]);
      expect.soft(records.find((row) => row.file === 'src/reexport-type.ts')?.edges).toEqual([{ to: 'types/boundary.d.ts', kind: 'type' }]);
      expect.soft(records.find((row) => row.file === 'src/type-require.cts')?.edges).toEqual([{ to: 'types/boundary.d.ts', kind: 'type' }]);
      expect.soft(records.find((row) => row.file === 'src/mixed-barrel.ts')?.edges).toEqual([
        { to: 'runtime/impl.js', kind: 'reexports' }, { to: 'types/boundary.d.ts', kind: 'type' },
      ]);
      expect.soft(records.find((row) => row.file === 'src/missing.ts')?.unknown).toBe('src/missing.ts — 1 relative specifier(s) that resolve to nothing: ./missing-provider');
      for (const file of ['types/boundary.d.ts', 'types/boundary.d.mts', 'types/boundary.d.cts']) {
        expect.soft(records.find((row) => row.file === file)?.edges, file).toEqual([{ to: 'types/local.ts', kind: 'type' }]);
        expect.soft(resolveTo({ root, resolvers: resolversFor({}), from: join(root, file), request: './local' }), file).toBeUndefined();
        expect.soft(native()!.resolveSources!(root, file, ['./local']), file).toEqual(['']);
      }
      const resolve = (request: string, tsconfig?: string) =>
        resolveTo({ resolvers: resolversFor({ tsconfig }), root, from: join(root, 'src/a.ts'), request });
      expect(['#dep', 'external', 'only', '#both', '../types/boundary.d.ts', 'fixture/dual', 'fixture/types'].map((request) => resolve(request)))
        .toEqual(['runtime/impl.js', undefined, 'types/local.ts', 'runtime/impl.js', undefined, 'runtime/impl.js', undefined]);
      const named = join(root, 'tsconfig.json');
      expect(['#dep', 'external', 'only', '#both'].map((request) => resolve(request, named)))
        .toEqual(['runtime/impl.js', 'types/local.ts', 'types/local.ts', 'types/local.ts']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('uses only explicit root paths on genuine misses', async () => {
    const root = realPath(await mkdtemp(join(tmpdir(), 'variance-root-paths-')));
    try {
      await write(root, 'package.json', JSON.stringify({ name: 'fixture', exports: {
        './invalid': '../invalid.js', './types': './types.d.ts', './private': null,
      } }));
      const refused = ['fixture/invalid', 'fixture/types', 'fixture/private', 'fs'];
      const paths = Object.fromEntries([...refused, 'both'].map((name) => [name, ['./root.js']]));
      await write(root, 'tsconfig.json', JSON.stringify({ references: [{ path: './src' }], compilerOptions: { baseUrl: '.', paths: {
        ...paths, missing: ['./absent.js'], declaration: ['./types.d.ts', './root.js'],
        data: ['./absent.json', './data.json'], icon: ['./icon.svg'],
      } } }));
      await write(root, 'src/tsconfig.json', JSON.stringify({ compilerOptions: { paths: {
        both: ['./nested.js'], nested: ['./nested.js'],
      } } }));
      await write(root, 'root.js', 'export {};');
      await write(root, 'data.json', '{}');
      await write(root, 'icon.svg', '<svg/>');
      await write(root, 'base-only.ts', 'export {};');
      await write(root, 'src/nested.js', 'export {};');
      await write(root, 'types.d.ts', 'export interface Only {}');
      const expected: Record<string, string> = { both: 'root.js', data: 'data.json', icon: 'icon.svg' };
      const requests = [...Object.keys(expected), ...refused, 'base-only', 'nested', 'missing', 'declaration'];
      const file = 'src/a.ts';
      await write(root, file, requests.map((name) => `import '${name}';`).join('\n'));
      const records = await scanRelations({ root, dirs: ['src'] });
      expect.soft(records.find((row) => row.file === file)?.edges?.map((edge) => edge.to).sort())
        .toEqual(Object.values(expected).sort());
      const resolvers = resolversFor({});
      expect.soft(requests.map((request) => resolveTo({ root, from: join(root, file), request, resolvers })))
        .toEqual(requests.map((name) => expected[name]));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('checks the spelling of the mapped path when choosing among root candidates', async () => {
    const root = realPath(await mkdtemp(join(tmpdir(), 'variance-mapped-spelling-')));
    const file = 'src/a.ts';
    const cases: [string, string[], string | undefined][] = [
      ['Button', ['./button.ts'], 'button.ts'],
      ['WrongFile', ['./OTHER.ts'], undefined],
      ['NextFile', ['./OTHER.ts', './fallback.ts'], 'fallback.ts'],
      ['NextExtension', ['./Widget', './fallback.ts'], 'Widget.js'],
      ['WrongFolder', ['./SRC/inside.ts', './fallback.ts'], 'fallback.ts'],
      ['DirIndex', ['./COMPONENTS', './fallback.ts'], 'fallback.ts'],
      ['Linked', ['./link/child.ts'], 'real/child.ts'],
      ['LinkedFile', ['./button-link/child.ts'], 'case-target/Child.ts'],
      ['WrongEmitted', ['./pkg/out/SRC/inside.js', './fallback.ts'], 'fallback.ts'],
      ['RightEmitted', ['./pkg/out/src/inside.js'], 'pkg/lib/src/inside.ts'],
      ['Built', ['./build/built.ts'], undefined],
    ];
    try {
      const paths = Object.fromEntries(cases.map(([name, candidates]) => [name, candidates]));
      await write(root, 'tsconfig.json', JSON.stringify({ compilerOptions: { paths } }));
      await write(root, 'pkg/package.json', '{"name":"child"}');
      await write(root, 'pkg/tsconfig.json', '{"compilerOptions":{"outDir":"out","rootDir":"lib"}}');
      for (const to of ['button.ts', 'other.ts', 'fallback.ts', 'src/inside.ts', 'components/index.js',
        'widget.ts', 'Widget.js', 'real/child.ts', 'case-target/Child.ts', 'pkg/lib/src/inside.ts', 'build/built.ts']) {
        await write(root, to, 'export {};');
      }
      await symlink(join(root, 'real'), join(root, 'link'), 'dir');
      await mkdir(join(root, 'button-link'));
      await symlink(join(root, 'case-target/Child.ts'), join(root, 'button-link/child.ts'));
      const requests = cases.map(([name]) => name);
      await write(root, file, requests.map((name) => `import '${name}';`).join('\n'));
      const batch = native()!.scanBatch(root, [file]);
      expect(batch.values).toEqual(requests);
      const expected = cases.map(([, , target]) => target);
      expect.soft(batch.targets.map((target) => target || undefined)).toEqual(expected);
      const resolvers = resolversFor({});
      expect.soft(requests.map((request) => resolveTo({ root, from: join(root, file), request, resolvers }))).toEqual(expected);
      const listed = resolversFor({});
      listed.listed = new Set(['build/built.ts']);
      expect(resolveTo({ root, from: join(root, file), request: 'Built', resolvers: listed })).toBe('build/built.ts');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('type imports through a tsconfig nobody named', () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'variance-paths-'));

    // The shape every monorepo has: `paths` declared once at the root, and a
    // package `tsconfig` that only extends it. Nothing here is unusual, and
    // nothing here is configured — `tsconfig` is left at its default.
    await write(root, 'package.json', '{ "name": "fixture", "type": "module" }');
    await write(root, 'tsconfig.json', '{ "compilerOptions": { "baseUrl": ".", "paths": { "@fixture/*": ["packages/*/src"] } } }');
    await write(root, 'packages/ui/tsconfig.json', '{ "extends": "../../tsconfig.json" }');
    await write(root, 'packages/ui/src/index.ts', "import type { Clamp } from '@fixture/util';\nexport type Ui = Clamp;");
    await write(root, 'packages/util/src/index.ts', 'export type Clamp = (n: number) => number;');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('finds the alias without being told where the config is', async () => {
    const records = await scanRelations({ root, dirs: ['packages'] });
    const ui = records.find((record) => record.file === 'packages/ui/src/index.ts');

    // The default is `auto`, which means "walk up from the importing file until
    // a `tsconfig` turns up". Handed a directory instead of that file, the
    // resolver has nothing to walk up from and quietly behaves as though no
    // config existed — and a bare specifier that resolves to nothing is not a
    // hole, so the edge simply is not there and no error says so.
    expect(ui?.edges).toEqual([{ to: 'packages/util/src/index.ts', kind: 'type' }]);
    expect(ui?.unresolved).toBeUndefined();
  });

  it('agrees with the same config named explicitly', async () => {
    const found = await scanRelations({ root, dirs: ['packages'] });
    const told = await scanRelations({ root, dirs: ['packages'], tsconfig: join(root, 'tsconfig.json') });

    // Naming the root config was the workaround while discovery was broken.
    // It has to stop being a difference, or the workaround is still the fix.
    expect(found).toEqual(told);
  });
});

/**
 * One directory, two configs, and a memo that has to tell them apart.
 *
 * A directory is the wrong unit for a resolution and a solution-style build is
 * where that stops being pedantry: the project governing a file is chosen by
 * matching the file against each reference's `include` and `exclude`, which is a
 * filename test, so one `src` can hold files under `paths` tables that disagree.
 * The damage is not a missing edge — those are counted and reported — but a
 * confident wrong one, to a real file in this repository that the specifier does
 * not name, chosen by whichever file the walk reached first.
 */
describe('two files in one directory under configs that disagree', () => {
  let root: string;

  beforeAll(async () => {
    root = realPath(await mkdtemp(join(tmpdir(), 'variance-projects-')));

    // The layout `tsc --build` is for: a root config that compiles nothing and
    // only names its references, and one project per half of `src`. Splitting
    // app from spec by filename is the ordinary way to give tests their own
    // aliases without a second source tree.
    await write(root, 'package.json', '{ "name": "fixture", "type": "module" }');
    await write(root, 'tsconfig.json', '{ "files": [], "references": [{ "path": "./tsconfig.app.json" }, { "path": "./tsconfig.spec.json" }] }');
    await write(root, 'tsconfig.app.json', '{ "compilerOptions": { "baseUrl": ".", "paths": { "@fixture/target": ["src/app-target.ts"] } }, "include": ["src/**/*.ts"], "exclude": ["src/**/*.test.ts"] }');
    await write(root, 'tsconfig.spec.json', '{ "compilerOptions": { "baseUrl": ".", "paths": { "@fixture/target": ["src/spec-target.ts"] } }, "include": ["src/**/*.test.ts"] }');

    // The same specifier, spelled the same way, correct in both files, and
    // pointing somewhere different in each.
    await write(root, 'src/widget.ts', "import { target } from '@fixture/target';\nexport const widget = target;");
    await write(root, 'src/widget.test.ts', "import { target } from '@fixture/target';\nexport const spec = target;");
    await write(root, 'src/app-target.ts', 'export const target = 1;');
    await write(root, 'src/spec-target.ts', 'export const target = 2;');
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('gives each file the target its own project names', async () => {
    const records = await scanRelations({ root, dirs: ['src'], tsconfig: join(root, 'tsconfig.json') });
    const edgesOf = (file: string) => records.find((record) => record.file === file)?.edges;

    // Both are asserted because only one of them is wrong under a directory key
    // and nothing in the repository decides which: it is the order the walk
    // happened to list a directory in. Asserting either one alone is a test that
    // passes on half the machines it runs on.
    expect(edgesOf('src/widget.ts')).toEqual([{ to: 'src/app-target.ts', kind: 'imports' }]);
    expect(edgesOf('src/widget.test.ts')).toEqual([{ to: 'src/spec-target.ts', kind: 'imports' }]);
  });

  it('agrees with each file asked on its own', async () => {
    // The real path because resolution returns one, and on macOS a temporary
    // directory is reached through a link that would put every answer outside
    // the repository.
    const real = realPath(root);
    const alone = (file: string) =>
      resolveTo({
        resolvers: resolversFor({ tsconfig: join(real, 'tsconfig.json') }),
        root: real,
        from: join(real, file),
        request: '@fixture/target',
      });

    // A resolver with an empty memo is the only ground truth available — it
    // cannot have been handed anything. Sharing one is an optimisation, and an
    // optimisation that changes an answer is not one.
    expect(alone('src/widget.ts')).toBe('src/app-target.ts');
    expect(alone('src/widget.test.ts')).toBe('src/spec-target.ts');
  });
});

async function write(root: string, path: string, contents: string): Promise<void> {
  const file = join(root, path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${contents}\n`, 'utf8');
}
