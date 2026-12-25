import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { customConditionsFor } from './conditions.js';
import { native, nativeAvailable } from './addon.js';
import { realPath, resolveTo, resolversFor, type ResolveOptions } from './resolve.js';
import { scanRelations } from './test-support/scan.js';

/**
 * A workspace package that exports its source under a condition of its own.
 *
 * `@acme/lib` exports `./src/index.ts` under `@acme/source` and `./dist/index.js`
 * under `import`, and there is no `dist/`: the checkout holds source, and the
 * build is somebody else's step. TypeScript is told about the condition in
 * `customConditions`, which is the owner of what `@acme/lib` means here. A
 * resolver that does not read the option lands on the missing `dist/`, and the
 * edge from `app` to `lib` is not there — so a change to `lib` reaches nothing
 * in `app`, and no error says so.
 */

const IMPORTER = 'packages/app/src/index.ts';
const TARGET = 'packages/lib/src/index.ts';
const roots: string[] = [];

afterAll(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
});

/** The workspace, with `files` laid over it. */
async function workspace(files: Readonly<Record<string, string>>): Promise<string> {
  const root = realPath(await mkdtemp(join(tmpdir(), 'variance-conditions-')));
  roots.push(root);
  const base: Record<string, string> = {
    'package.json': '{ "name": "fixture", "private": true, "workspaces": ["packages/*"] }',
    'packages/lib/package.json': JSON.stringify({
      name: '@acme/lib',
      type: 'module',
      exports: { '.': { '@acme/source': './src/index.ts', import: './dist/index.js' } },
    }),
    [TARGET]: 'export const clamp = (n: number) => n;\n',
    'packages/app/package.json': '{ "name": "@acme/app", "type": "module" }',
    [IMPORTER]: "import { clamp } from '@acme/lib';\nexport const App = () => clamp(1);\n",
  };
  for (const [path, contents] of Object.entries({ ...base, ...files })) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), contents);
  }
  await mkdir(join(root, 'node_modules/@acme'), { recursive: true });
  await symlink('../../packages/lib', join(root, 'node_modules/@acme/lib'));
  return root;
}

const WITH = '{ "compilerOptions": { "customConditions": ["@acme/source"] } }';
const WITHOUT = '{ "compilerOptions": { "strict": true } }';

async function scanned(root: string, options: ResolveOptions = {}): Promise<readonly string[] | undefined> {
  const records = await scanRelations({ root, dirs: ['packages'], ...options });
  return records.find((record) => record.file === IMPORTER)?.edges?.map((edge) => edge.to);
}

function oracle(root: string, options: ResolveOptions = {}): string | undefined {
  return resolveTo({
    resolvers: resolversFor(options),
    root,
    from: join(root, IMPORTER),
    request: '@acme/lib',
  });
}

describe('a condition only the tsconfig names', () => {
  it('leaves the edge out when no tsconfig names it', async () => {
    const root = await workspace({ 'tsconfig.json': WITHOUT });

    expect(await scanned(root) ?? []).not.toContain(TARGET);
    expect(oracle(root)).toBeUndefined();
  });

  it('reaches the source the condition exports on a package miss when the checkout root names it', async () => {
    const root = await workspace({ 'tsconfig.json': WITH });

    expect(await scanned(root)).toContain(TARGET);
    expect(oracle(root)).toBe(TARGET);
  });

  it('keeps an active null package entry denied when a root condition or path would supply a file', async () => {
    const root = await workspace({
      'tsconfig.json': JSON.stringify({ compilerOptions: {
        customConditions: ['workspace'], paths: { '#private': ['./mapped.js'], '@acme/lib/*': ['./mapped.js'] },
      } }),
      'packages/lib/package.json': JSON.stringify({ name: '@acme/lib', exports: {
        './private': { workspace: './src/index.ts', import: null },
        './default': { import: null, default: './wrong.js' },
        './visible': { workspace: './src/index.ts' }, './array': [null, './src/index.ts'],
      } }),
      'packages/app/package.json': JSON.stringify({ name: '@acme/app', imports: {
        '#private': { workspace: './local.js', import: null },
      } }),
      'packages/app/local.js': 'export {};',
      'packages/lib/wrong.js': 'export {};',
      'mapped.js': 'export {};',
      [IMPORTER]: "import '@acme/lib/private'; import '#private'; import '@acme/lib/default'; import '@acme/lib/visible'; import '@acme/lib/array';",
    });
    expect.soft(await scanned(root)).toEqual([TARGET]);
    const resolvers = resolversFor({});
    expect(['@acme/lib/private', '#private', '@acme/lib/default', '@acme/lib/visible', '@acme/lib/array'].map((request) =>
      resolveTo({ root, from: join(root, IMPORTER), request, resolvers }))).toEqual([undefined, undefined, undefined, TARGET, TARGET]);
  });

  it('inherits the option through extends', async () => {
    const root = await workspace({
      'tsconfig.base.json': WITH,
      'tsconfig.json': '{ "extends": "./tsconfig.base.json" }',
    });

    expect(await scanned(root)).toContain(TARGET);
    expect(oracle(root)).toBe(TARGET);
  });

  it('keeps its own option beside a base that is not there, and none when a base cannot be read', async () => {
    const root = await workspace({
      'tsconfig.json': JSON.stringify({ extends: '@missing/base', compilerOptions: { customConditions: ['@acme/source'] } }),
      'broken/base.json': '{ nope',
      'broken/tsconfig.json': JSON.stringify({ extends: ['./base.json', '@missing/base'], compilerOptions: { customConditions: ['@acme/source'] } }),
    });

    expect(customConditionsFor(join(root, 'tsconfig.json'))(join(root, IMPORTER))).toEqual(['@acme/source']);
    expect(customConditionsFor(join(root, 'broken/tsconfig.json'))(join(root, IMPORTER))).toEqual([]);
  });

  it('lets a child clear what it inherits with null or an empty list', async () => {
    for (const cleared of ['null', '[]']) {
      const root = await workspace({
        'tsconfig.json': WITH,
        'packages/app/tsconfig.json': `{ "extends": "../../tsconfig.json", "compilerOptions": { "customConditions": ${cleared} } }`,
      });

      expect(await scanned(root), cleared).toContain(TARGET);
      expect(oracle(root), cleared).toBe(TARGET);
      const project = { tsconfig: join(root, 'packages/app/tsconfig.json') };
      expect(await scanned(root, project) ?? [], cleared).not.toContain(TARGET);
      expect(oracle(root, project), cleared).toBeUndefined();
    }
  });

  it('reads the option from a tsconfig the caller names', async () => {
    const root = await workspace({ 'tsconfig.json': WITHOUT, 'tsconfig.source.json': WITH });
    const named = { tsconfig: join(root, 'tsconfig.source.json') };

    expect(await scanned(root, named)).toContain(TARGET);
    expect(oracle(root, named)).toBe(TARGET);
  });

  it('reads no conditions from a project that references itself, which oxc refuses', async () => {
    const root = await workspace({
      'packages/app/tsconfig.json': JSON.stringify({
        compilerOptions: { customConditions: ['@acme/source'] },
        references: [{ path: '.' }],
      }),
    });

    expect(await scanned(root) ?? []).not.toContain(TARGET);
    expect(customConditionsFor('auto')(join(root, IMPORTER))).toEqual([]);
  });

  it('reads no conditions from a project whose reference is missing, which oxc refuses', async () => {
    const root = await workspace({
      'packages/app/tsconfig.json': JSON.stringify({
        compilerOptions: { customConditions: ['@acme/source'] },
        references: [{ path: '../absent' }],
      }),
    });

    expect(await scanned(root) ?? []).not.toContain(TARGET);
    expect(customConditionsFor('auto')(join(root, IMPORTER))).toEqual([]);
  });

  it('answers from each side of a reference cycle, reading each side one level deep', async () => {
    const root = await workspace({
      'packages/app/tsconfig.json': JSON.stringify({
        compilerOptions: { customConditions: ['@acme/source'] },
        references: [{ path: '../lib' }],
      }),
      'packages/lib/tsconfig.json': JSON.stringify({
        compilerOptions: { customConditions: ['@acme/lib-source'] },
        references: [{ path: '../app' }],
      }),
    });
    for (const entry of ['app', 'lib']) {
      const conditions = customConditionsFor(join(root, `packages/${entry}/tsconfig.json`));
      expect(conditions(join(root, IMPORTER))).toEqual(['@acme/source']);
      expect(conditions(join(root, TARGET))).toEqual(['@acme/lib-source']);
      expect(conditions(join(root, IMPORTER))).toEqual(['@acme/source']);
    }
  });

  it('reads no tsconfig when the caller turns it off', async () => {
    const root = await workspace({ 'tsconfig.json': WITH });
    const off = { tsconfig: false } as const;

    expect(await scanned(root, off) ?? []).not.toContain(TARGET);
    expect(oracle(root, off)).toBeUndefined();
  });

  it('follows no paths when the caller turns the tsconfig off', async () => {
    const root = await workspace({
      'tsconfig.json': JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '~lib': [TARGET] } } }),
      [IMPORTER]: "import { clamp } from '~lib';\nexport const App = () => clamp(1);\n",
    });

    expect(await scanned(root, { tsconfig: join(root, 'tsconfig.json') })).toContain(TARGET);
    expect(await scanned(root)).toContain(TARGET);
    expect(await scanned(root, { tsconfig: false }) ?? []).not.toContain(TARGET);
  });

  it('keeps an existing ordinary entry when a root condition selects another implementation', async () => {
    const ordinary = 'packages/lib/src/ordinary.js';
    const root = await workspace({
      'tsconfig.json': WITH,
      'packages/lib/package.json': JSON.stringify({ name: '@acme/lib', exports: {
        '@acme/source': './src/index.ts', import: './src/ordinary.js',
      } }),
      [ordinary]: 'export const clamp = 1;',
    });
    expect(await scanned(root)).toEqual([ordinary]);
    expect(oracle(root)).toBe(ordinary);
  });

  it('uses explicit runtime conditions in auto mode', async () => {
    const root = await workspace({ 'tsconfig.json': WITHOUT });
    const options = { conditionNames: ['@acme/source', 'import'] };
    expect(await scanned(root, options)).toContain(TARGET);
    expect(oracle(root, options)).toBe(TARGET);
  });

  it('finds the executable export when a supplied condition selects a declaration', async () => {
    const root = await workspace({
      'packages/lib/package.json': JSON.stringify({
        name: '@acme/lib', exports: { '.': { editor: './declarations.d.ts', browser: './src/index.ts', import: './server.js' } },
      }),
      'packages/lib/declarations.d.ts': 'export declare function clamp(n: number): number;',
      'packages/lib/server.js': 'export const server = 1;',
    });
    const options = { conditionNames: ['browser', 'editor', 'import'] };
    expect.soft(await scanned(root, options) ?? []).toContain(TARGET);
    expect(oracle(root, options)).toBe(TARGET);
  });

  it('finds an active require entry behind an import declaration', async () => {
    const root = await workspace({
      'packages/lib/package.json': JSON.stringify({ name: '@acme/lib', exports: { import: './types.d.ts', require: './index.cjs' } }),
      'packages/lib/types.d.ts': 'export declare const value: number;',
      'packages/lib/index.cjs': 'exports.value = 1;',
      [IMPORTER]: "const lib = require('@acme/lib');",
    });
    expect.soft(await scanned(root)).toEqual(['packages/lib/index.cjs']);
    expect(oracle(root)).toBe('packages/lib/index.cjs');
  });

  it.each(['main', 'exports'])('follows the next imports condition when a package %s exposes only a declaration', async (entry) => {
    const root = await workspace({
      'packages/app/package.json': JSON.stringify({
        name: '@acme/app', imports: { '#dep': { source: 'types-only', import: './local.js' } },
      }),
      'node_modules/types-only/package.json': JSON.stringify({ name: 'types-only', [entry]: './types.d.ts' }),
      'node_modules/types-only/types.d.ts': 'export declare const value: number;',
      'packages/app/local.js': 'export const value = 1;',
      [IMPORTER]: "import '#dep';",
    });

    expect(await scanned(root)).toEqual(['packages/app/local.js']);
    expect(resolveTo({ resolvers: resolversFor({}), root, from: join(root, IMPORTER), request: '#dep' })).toBe('packages/app/local.js');
  });

  it('uses main when source and module both name declarations', async () => {
    const root = await workspace({
      'packages/lib/package.json': JSON.stringify({ name: '@acme/lib', source: './types.d.ts', module: './esm.d.mts', main: './index.cjs' }),
      'packages/lib/types.d.ts': 'export declare const value: number;',
      'packages/lib/esm.d.mts': 'export declare const value: number;',
      'packages/lib/index.cjs': 'exports.value = 1;',
    });
    expect.soft(await scanned(root)).toEqual(['packages/lib/index.cjs']);
    expect(oracle(root)).toBe('packages/lib/index.cjs');
  });

  it('keeps conditions a caller names as the whole set', async () => {
    const root = await workspace({ 'tsconfig.json': WITH });
    const named = { conditionNames: ['import', 'default'] };

    expect(await scanned(root, named) ?? []).not.toContain(TARGET);
    expect(oracle(root, named)).toBeUndefined();
  });

  it('takes the config that owns the file, not the nearest one', async () => {
    // The `tsconfig.json` in the fixture's `packages/app` owns only `lib/`, so
    // `src/index.ts` answers to the root config, which names the condition.
    const root = await workspace({
      'tsconfig.json': WITH,
      'packages/app/tsconfig.json': `{ "include": ["lib"], "compilerOptions": { "customConditions": [] } }`,
    });

    expect(customConditionsFor('auto')(join(root, IMPORTER))).toEqual(['@acme/source']);
    expect(await scanned(root)).toContain(TARGET);
  });
});

describe('the native scanner against the oracle, on custom conditions', () => {
  const cases: Record<string, Readonly<Record<string, string>>> = {
    without: { 'tsconfig.json': WITHOUT },
    with: { 'tsconfig.json': WITH },
    extended: {
      'tsconfig.base.json': WITH,
      'tsconfig.json': '{ "extends": "./tsconfig.base.json" }',
    },
    cleared: {
      'tsconfig.json': WITH,
      'packages/app/tsconfig.json': '{ "extends": "../../tsconfig.json", "compilerOptions": { "customConditions": null } }',
    },
    solution: {
      'tsconfig.json': '{ "files": [], "references": [{ "path": "./packages/app" }] }',
      'packages/app/tsconfig.json': '{ "extends": "../../tsconfig.base.json", "include": ["src"] }',
      'tsconfig.base.json': WITH,
    },
  };

  it.runIf(nativeAvailable()).each(Object.keys(cases))('agrees on %s', async (name) => {
    const root = await workspace(cases[name]!);
    const batch = native()!.scanBatch(root, [IMPORTER]);

    expect(batch.targets[0] ?? '').toBe(oracle(root) ?? '');
    expect(batch.targets[0] ?? '').toBe(name === 'without' || name === 'solution' ? '' : TARGET);
  });

  it.runIf(nativeAvailable())('agrees with the tsconfig off', async () => {
    const root = await workspace(cases['with']!);
    const batch = native()!.scanBatch(root, [IMPORTER], undefined, undefined, undefined, false);

    expect(batch.targets[0] ?? '').toBe(oracle(root, { tsconfig: false }) ?? '');
    expect(batch.targets[0] ?? '').toBe('');
  });
});
