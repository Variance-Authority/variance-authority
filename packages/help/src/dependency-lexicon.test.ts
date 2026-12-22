import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { dependencyStack, queryDependencyLexicon, refreshDependencyLexicon } from './dependency-lexicon.js';

const before = process.env['VARIANCE_AUTHORITY_CACHE'];
afterEach(() => {
  if (before === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = before;
});

it('indexes every declared available package, including one no source file imports, and refreshes changed declarations', async () => {
  process.env['VARIANCE_AUTHORITY_CACHE'] = mkdtempSync(join(tmpdir(), 'va-lexicon-cache-'));
  const root = mkdtempSync(join(tmpdir(), 'va-lexicon-fixture-'));
  execFileSync('git', ['init', '--quiet', root]);
  for (const [path, value] of Object.entries({
    'package.json': JSON.stringify({ name: 'fixture', workspaces: ['packages/*'], dependencies: { 'state-kit': '0.3.1', 'fancy-lib': '1.0.0', react: '19.0.0', globbing: '1.0.0' } }),
    'src/page.ts': "import { pulse } from 'undocumented-kit';\nexport const page = pulse();\n",
    'packages/alpha/package.json': JSON.stringify({ name: 'alpha', dependencies: { 'state-kit': '0.4.0' } }),
    'packages/alpha/src/page.ts': 'export const alpha = 1;\n',
    'packages/beta/package.json': JSON.stringify({ name: 'beta', devDependencies: { 'fancy-lib': '1.0.0' } }),
    'packages/beta/src/page.ts': 'export const beta = 1;\n',
  })) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), value);
  }
  execFileSync('git', ['add', '.'], { cwd: root });
  const installed = join(root, 'node_modules', 'state-kit');
  mkdirSync(installed, { recursive: true });
  writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'state-kit', version: '0.3.1', main: 'index.js', types: 'index.d.ts' }));
  writeFileSync(join(installed, 'index.js'), 'export const makeStore = (value) => value;\n');
  writeFileSync(join(installed, 'index.d.ts'), '/** Keep local state. */\nexport declare function makeStore<T>(value: T): T;\n');
  const alphaInstall = join(root, 'packages', 'alpha', 'node_modules', 'state-kit');
  mkdirSync(alphaInstall, { recursive: true });
  writeFileSync(join(alphaInstall, 'package.json'), JSON.stringify({ name: 'state-kit', version: '0.4.0', main: 'index.js', types: 'index.d.ts' }));
  writeFileSync(join(alphaInstall, 'index.js'), 'export const makeStore = (value) => value;\n');
  writeFileSync(join(alphaInstall, 'index.d.ts'), '/** Keep feature state. */\nexport declare function makeStore<T>(value: T): T;\n');
  const unrelated = join(root, 'node_modules', 'fancy-lib');
  mkdirSync(unrelated, { recursive: true });
  writeFileSync(join(unrelated, 'package.json'), JSON.stringify({ name: 'fancy-lib', version: '1.0.0', main: 'index.js', types: 'index.d.ts' }));
  writeFileSync(join(unrelated, 'index.js'), 'export const flashy = () => {};\n');
  writeFileSync(join(unrelated, 'index.d.ts'), 'export declare function flashy(): void;\n');
  const react = join(root, 'node_modules', 'react');
  mkdirSync(react, { recursive: true });
  writeFileSync(join(react, 'package.json'), JSON.stringify({ name: 'react', version: '19.0.0', main: 'index.js' }));
  writeFileSync(join(react, 'index.js'), 'export const useState = (value) => value;\n');
  const types = join(root, 'node_modules', '@types', 'react');
  mkdirSync(types, { recursive: true });
  writeFileSync(join(types, 'package.json'), JSON.stringify({ name: '@types/react', version: '19.0.1', types: 'index.d.ts' }));
  writeFileSync(join(types, 'index.d.ts'), 'export = React;\ndeclare namespace React {\n/** Read state. */\nfunction useState<T>(value: T): T;\n}\n');
  const globbing = join(root, 'node_modules', 'globbing');
  mkdirSync(globbing, { recursive: true });
  writeFileSync(join(globbing, 'package.json'), JSON.stringify({ name: 'globbing', version: '1.0.0', main: 'index.js' }));
  writeFileSync(join(globbing, 'index.js'), 'module.exports = () => true;\n');
  const globbingTypes = join(root, 'node_modules', '@types', 'globbing');
  mkdirSync(join(globbingTypes, 'lib'), { recursive: true });
  writeFileSync(join(globbingTypes, 'package.json'), JSON.stringify({ name: '@types/globbing', version: '1.0.1', types: 'index.d.ts' }));
  writeFileSync(join(globbingTypes, 'index.d.ts'), 'import globbing = require("./lib/globbing");\nexport = globbing;\n');
  writeFileSync(join(globbingTypes, 'lib', 'globbing.d.ts'), '/** Match a path. */\ndeclare function globbing(value: string): boolean;\nexport = globbing;\n');
  const observed = join(root, 'node_modules', 'undocumented-kit');
  mkdirSync(observed, { recursive: true });
  writeFileSync(join(observed, 'package.json'), JSON.stringify({ name: 'undocumented-kit', version: '1.0.0', main: 'index.js', types: 'index.d.ts' }));
  writeFileSync(join(observed, 'index.js'), 'export const pulse = () => true;\n');
  writeFileSync(join(observed, 'index.d.ts'), 'export declare function pulse(): boolean;\n');
  const transitive = join(root, 'node_modules', 'transitive-only');
  mkdirSync(transitive, { recursive: true });
  writeFileSync(join(transitive, 'package.json'), JSON.stringify({ name: 'transitive-only', version: '1.0.0', main: 'index.js', types: 'index.d.ts' }));
  writeFileSync(join(transitive, 'index.js'), 'export const unused = true;\n');
  writeFileSync(join(transitive, 'index.d.ts'), 'export declare const unused: true;\n');
  await updateSourceIndex(root);
  const first = await refreshDependencyLexicon(root);
  expect(first).toMatchObject({ packages: 7, entrypoints: 6, reused: 0, unavailable: 0 });
  const stacked = (file: string) => dependencyStack(root, [file], 0, 100)?.rows
    .map((row) => [row.manifest, row.package, row.state, row.declaredAs, row.imports, row.site]);
  expect(stacked('src/page.ts')).toEqual([
    ['package.json', 'undocumented-kit', 'imported', undefined, 1, 'src/page.ts:1'],
    ['package.json', 'fancy-lib', 'unused', 'dependency', 0, undefined], ['package.json', 'globbing', 'unused', 'dependency', 0, undefined],
    ['package.json', 'react', 'unused', 'dependency', 0, undefined], ['package.json', 'state-kit', 'unused', 'dependency', 0, undefined],
  ]);
  expect(stacked('packages/alpha/src/page.ts')).toEqual([['packages/alpha/package.json', 'state-kit', 'unused', 'dependency', 0, undefined]]);
  expect(stacked('packages/beta/src/page.ts')).toEqual([['packages/beta/package.json', 'fancy-lib', 'unused', 'dev', 0, undefined]]);
  expect(queryDependencyLexicon(root, 'flashy', ['packages/beta/src/page.ts'])?.shown[0]).toMatchObject({ manifest: 'packages/beta/package.json', declaredAs: 'dev', imports: 0 });
  expect(queryDependencyLexicon(root, 'pulse')?.shown[0]).toMatchObject({ manifest: 'package.json', imports: 1, site: 'src/page.ts:1', imported: true });
  expect(queryDependencyLexicon(root, 'nothing-matches', ['packages/beta/src/page.ts'])).toMatchObject({ total: 0, scope: { owners: ['packages/beta/package.json'], packages: 1 } });
  expect(queryDependencyLexicon(root, '', undefined, false, undefined, 100)?.shown.map((match) => match.name).sort()).toEqual(['React', 'flashy', 'globbing', 'makeStore', 'makeStore', 'pulse', 'useState']);
  expect(queryDependencyLexicon(root, 'unused')?.total).toBe(0);
  expect(queryDependencyLexicon(root, 'useState', undefined, true, 'react')?.shown[0]).toMatchObject({ version: '19.0.0', declarationProvider: '@types/react@19.0.1' });
  expect(queryDependencyLexicon(root, 'makeStore', ['packages/alpha/src/page.ts'])?.shown.map((match) => `${match.specifier}@${match.version}`)).toEqual(['state-kit@0.4.0']);
  expect(queryDependencyLexicon(root, 'makeStore', ['packages/beta/src/page.ts'])?.total).toBe(0);
  expect(queryDependencyLexicon(root, 'makeStore')?.total).toBe(2);
  expect(queryDependencyLexicon(root, 'globbing', undefined, true, 'globbing')?.shown[0]?.signature).toContain('value: string');
  // A catalogue that does not read is written again from nothing, and the refresh after it has nothing to do.
  writeFileSync(first.path, 'not a catalogue');
  expect((await refreshDependencyLexicon(root)).reused).toBe(0);
  expect(await refreshDependencyLexicon(root)).toMatchObject({ outcome: 'unchanged', reused: 6 });
  writeFileSync(join(installed, 'index.d.ts'), '/** Use local state. */\nexport declare function makeStore<T>(value: T, id: string): T;\n');
  expect((await refreshDependencyLexicon(root)).reused).toBe(5);
  expect(queryDependencyLexicon(root, 'makeStore', undefined, true, 'state-kit')?.shown.map((match) => match.signature)).toEqual([
    expect.stringContaining('id: string'), expect.not.stringContaining('id: string'),
  ]);
});

it('reads a subpath a package wildcard opens only when a source file imports it', async () => {
  process.env['VARIANCE_AUTHORITY_CACHE'] = mkdtempSync(join(tmpdir(), 'va-lexicon-cache-'));
  const root = mkdtempSync(join(tmpdir(), 'va-lexicon-wildcard-'));
  execFileSync('git', ['init', '--quiet', root]);
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture', dependencies: { wildcard: '1.0.0' } }));
  writeFileSync(join(root, 'src/page.ts'), "import { deepName } from 'wildcard/deep.d.ts';\nexport const page = deepName;\n");
  execFileSync('git', ['add', '.'], { cwd: root });
  const installed = join(root, 'node_modules', 'wildcard');
  mkdirSync(join(installed, 'node_modules', 'nested'), { recursive: true });
  writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'wildcard', version: '1.0.0', exports: { '.': './public.d.ts', './*': './*' } }));
  writeFileSync(join(installed, 'public.d.ts'), "export declare const publicName: true;\nexport { privateName } from 'nested';\n");
  writeFileSync(join(installed, 'other.d.ts'), 'export declare const otherName: true;\n');
  writeFileSync(join(installed, 'deep.d.ts'), 'export declare const deepName: true;\n');
  writeFileSync(join(installed, 'node_modules', 'nested', 'package.json'), JSON.stringify({ name: 'nested', version: '1.0.0', types: 'private.d.ts' }));
  writeFileSync(join(installed, 'node_modules', 'nested', 'private.d.ts'), 'export declare const privateName: true;\n');
  await updateSourceIndex(root);
  await refreshDependencyLexicon(root);
  const specifiers = queryDependencyLexicon(root, '', undefined, false, undefined, 100)?.shown.map((match) => match.specifier).sort();
  expect(specifiers).toEqual(['wildcard', 'wildcard/deep.d.ts']);
  expect(dependencyStack(root, ['src/page.ts'])?.rows).toMatchObject([{ package: 'wildcard', specifiers: 2, imports: 1, site: 'src/page.ts:1' }]);
  expect(queryDependencyLexicon(root, 'deepName')?.total).toBe(1);
  expect(queryDependencyLexicon(root, 'otherName')?.total).toBe(0);
  expect(queryDependencyLexicon(root, 'privateName')?.total).toBe(0);
});

it('reads a namespace a declaration assigns to its export however the statement is spaced', async () => {
  process.env['VARIANCE_AUTHORITY_CACHE'] = mkdtempSync(join(tmpdir(), 'va-lexicon-cache-'));
  const root = mkdtempSync(join(tmpdir(), 'va-lexicon-assigned-'));
  execFileSync('git', ['init', '--quiet', root]);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture', dependencies: { tight: '1.0.0', loose: '1.0.0' } }));
  execFileSync('git', ['add', '.'], { cwd: root });
  const declare = (name: string, body: string): void => {
    const installed = join(root, 'node_modules', name);
    mkdirSync(installed, { recursive: true });
    writeFileSync(join(installed, 'package.json'), JSON.stringify({ name, version: '1.0.0', types: 'index.d.ts' }));
    writeFileSync(join(installed, 'index.d.ts'), body);
  };
  declare('tight', 'export=Tight;\ndeclare namespace Tight {\nfunction squeeze(): boolean;\n}\n');
  declare('loose', 'export   =   Loose\ndeclare namespace Loose {\nfunction relax(): boolean;\n}\n');
  await updateSourceIndex(root);
  await refreshDependencyLexicon(root);
  const names = queryDependencyLexicon(root, '', undefined, false, undefined, 100)?.shown.map((match) => match.name).sort();
  expect(names).toEqual(['Loose', 'Tight', 'relax', 'squeeze']);
  const squeeze = queryDependencyLexicon(root, 'squeeze', undefined, true)?.shown[0];
  expect(squeeze).toMatchObject({ kind: 'function', line: 3, signature: 'function squeeze(): boolean;' });
});

it('names the function a package hands out, not an earlier one spelled the same', async () => {
  process.env['VARIANCE_AUTHORITY_CACHE'] = mkdtempSync(join(tmpdir(), 'va-lexicon-cache-'));
  const root = mkdtempSync(join(tmpdir(), 'va-lexicon-fixture-'));
  execFileSync('git', ['init', '--quiet', root]);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture', dependencies: { 'same-kit': '1.0.0' } }));
  execFileSync('git', ['add', '.'], { cwd: root });
  const installed = join(root, 'node_modules', 'same-kit');
  mkdirSync(installed, { recursive: true });
  writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'same-kit', version: '1.0.0', types: 'index.ts' }));
  writeFileSync(join(installed, 'index.ts'), 'function same() {}\nexport = function same(value: string) { return value; };\n');
  await updateSourceIndex(root);
  await refreshDependencyLexicon(root);

  expect(queryDependencyLexicon(root, 'default', undefined, true, 'same-kit')?.shown[0]).toMatchObject({ line: 2, signature: 'function same(value: string)' });
});

it.each([
  ['every declaration `export { Kind }` binds, sharing a line with one', 'declare const Kind: 1; export { Kind };\ntype Kind = string;\n', ['const', 'type']],
  ['only what its export statement declares', 'export declare const Kind: 1;\ntype Kind = string;\n', ['const']],
  ['only what its export statement declares, above it', 'declare const Kind: 1;\nexport type Kind = string;\n', ['type']],
  ['only what its export statement declares, on a shared line', 'declare const Kind: 1; export type Kind = string;\n', ['type']],
])('keeps %s', async (_, source, kinds) => {
  process.env['VARIANCE_AUTHORITY_CACHE'] = mkdtempSync(join(tmpdir(), 'va-lexicon-cache-'));
  const root = mkdtempSync(join(tmpdir(), 'va-lexicon-fixture-'));
  execFileSync('git', ['init', '--quiet', root]);
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'fixture', dependencies: { 'kind-kit': '1.0.0' } }));
  execFileSync('git', ['add', '.'], { cwd: root });
  const installed = join(root, 'node_modules', 'kind-kit');
  mkdirSync(installed, { recursive: true });
  writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'kind-kit', version: '1.0.0', types: 'index.d.ts' }));
  writeFileSync(join(installed, 'index.d.ts'), source);
  await updateSourceIndex(root);
  await refreshDependencyLexicon(root);

  expect(queryDependencyLexicon(root, 'Kind', undefined, true, 'kind-kit')?.shown.map((one) => one.kind).sort()).toEqual(kinds);
});
