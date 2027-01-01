import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, paragraph, run } from './ask-packages.fixture.js';

/**
 * A barrel no package entry publishes: `barrels` lists each import through it
 * with the module that declares the name, through every barrel between them.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-barrels-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const INTERNAL = {
  'packages/lib/src/internal/index.ts': "export * from './math.js';\nexport { formatPrice as price } from './deep/index.js';\n",
  'packages/lib/src/internal/deep/index.ts': "export { formatPrice } from './format.js';\n",
  'packages/lib/src/cart.ts': "import { addTax, price } from './internal/index.js';\nexport const cart = price(addTax(1));\n",
};

const EFFECTS = {
  'packages/setup/package.json': JSON.stringify({ name: '@acme/setup', sideEffects: ['./src/parts/index.ts'] }),
  'packages/setup/src/parts/index.ts': "export { part } from './part.js';\n",
  'packages/setup/src/parts/part.ts': 'export const part = 1;\n',
  'packages/setup/src/use.ts': "import { part } from './parts/index.js';\nexport const used = part;\n",
};

async function barrels(more: Readonly<Record<string, string>>, ...args: readonly string[]): Promise<string> {
  checkout(more);
  expect((await run(['index'])).code).toBe(EXIT_CLEAN);
  const asked = await run(['ask', 'barrels', ...args]);
  expect(asked.err).toBe('');
  expect(asked.code).toBe(EXIT_CLEAN);
  return asked.out;
}

describe('barrels no entry publishes', () => {
  it('names the declaring module of a name behind a star, a rename and a second barrel', async () => {
    const said = paragraph(await barrels(INTERNAL), /^packages\/lib\/src\/internal\/index\.ts/u);
    expect(said).toContain('packages/lib/src/cart.ts:1  addTax → packages/lib/src/internal/math.ts');
    expect(said).toContain('packages/lib/src/cart.ts:1  price → packages/lib/src/internal/deep/format.ts as formatPrice');
  });

  it('leaves a published entry point out, and says so', async () => {
    const out = await barrels(INTERNAL);
    expect(out).not.toMatch(/^packages\/lib\/src\/index\.ts/mu);
    expect(out).toContain('1 barrel a package entry publishes is left out');
  });

  it('leaves out a barrel another package imports, though no entry publishes it', async () => {
    const more = {
      'packages/bare/package.json': JSON.stringify({ name: '@acme/bare' }),
      'packages/bare/src/index.ts': "export { bare } from './bare.js';\n",
      'packages/bare/src/bare.ts': 'export const bare = 1;\n',
      'packages/bare/src/own.ts': "import { bare } from './index.js';\nexport const own = bare;\n",
      'apps/app/src/bare.ts': "import { bare } from '../../../packages/bare/src/index.js';\nexport const held = bare;\n",
    };
    const out = await barrels({ ...INTERNAL, ...more });
    expect(out).not.toContain('packages/bare/src/index.ts');
    expect(out).toContain('1 barrel another package imports is left out');
    expect((await run(['ask', 'barrels', '--from', 'packages/bare/src/index.ts'])).err).toContain('packages/bare/src/index.ts is imported by another package');
  });

  it('says a barrel declares side effects', async () => {
    const out = await barrels(EFFECTS);
    expect(out).toContain('no longer loads what else the barrel takes names from');
    const said = paragraph(out, /^packages\/setup\/src\/parts\/index\.ts/u);
    expect(said).toContain('declares side effects');
    expect(said).toContain('packages/setup/src/use.ts:1  part → packages/setup/src/parts/part.ts');
  });

  it('says how a module taken whole is used, and names each member read off it', async () => {
    const said = await barrels({
      ...INTERNAL,
      'packages/lib/src/whole.ts': "import * as all from './internal/index.js';\nexport const kept = all;\n",
      'packages/lib/src/member.ts': "import * as all from './internal/index.js';\nexport const taxed = all.addTax(1);\n",
      'packages/lib/src/loads.ts': "import './internal/index.js';\nexport const loads = 1;\n",
    }, '--from', 'packages/lib/src/internal/index.ts');
    expect(said).toContain('packages/lib/src/whole.ts:2  the whole module, no one name of it');
    expect(said).toContain('packages/lib/src/member.ts:2  addTax → packages/lib/src/internal/math.ts, read off the whole module');
    expect(said).toContain('packages/lib/src/loads.ts:1  no name: it loads the barrel for its effect');
  });

  it('names what an `export *` of the barrel passes on, but for the names its file exports itself', async () => {
    const said = await barrels({
      ...INTERNAL,
      'packages/lib/src/again.ts': "export * from './internal/index.js';\nexport const price = 1;\n",
    }, '--from=packages/lib/src/internal');
    const again = said.split('\n').filter((line) => line.includes('again.ts'));
    expect(again).toEqual([
      '  packages/lib/src/again.ts:1  * → packages/lib/src/internal/math.ts, passed on by `export *`',
    ]);
  });

  it('answers an `export *` of a barrel with that barrel\'s own lines, a star it writes of another barrel among them', async () => {
    const said = await barrels({
      'packages/lib/src/one.ts': 'export const x = 1;\nexport const both = 1;\n',
      'packages/lib/src/two.ts': 'export const x = 2;\nexport const both = 2;\n',
      'packages/lib/src/first/index.ts': "export { x, both } from '../one.js';\n",
      'packages/lib/src/second/index.ts': "export { both } from '../two.js';\n",
      'packages/lib/src/outer/index.ts': "export * from '../first/index.js';\nexport * from '../second/index.js';\nexport { x } from '../two.js';\n",
      'packages/lib/src/pass.ts': "export * from './outer/index.js';\nexport const own = 1;\n",
    }, '--from', 'packages/lib/src/outer');
    expect(said.split('\n').filter((line) => line.includes('pass.ts'))).toEqual([
      '  packages/lib/src/pass.ts:1  * → packages/lib/src/first/index.ts, passed on by `export *`',
      '  packages/lib/src/pass.ts:1  * → packages/lib/src/second/index.ts, passed on by `export *`',
      '  packages/lib/src/pass.ts:1  x → packages/lib/src/two.ts, passed on by `export *`',
    ]);
  });

  it('names another package, and no file inside it, where a barrel stars a barrel of that package', async () => {
    const said = await barrels({
      'packages/bare/package.json': JSON.stringify({ name: '@acme/bare', exports: './src/index.ts' }),
      'packages/bare/src/index.ts': "export { bare } from './bare.js';\n",
      'packages/bare/src/bare.ts': 'export const bare = 1;\n',
      'packages/lib/src/reach/index.ts': "export * from '@acme/bare';\n",
      'packages/lib/src/reached.ts': "export * from './reach/index.js';\n",
    }, '--from', 'packages/lib/src/reach');
    expect(said).toContain("packages/lib/src/reached.ts:1  * → '@acme/bare', passed on by `export *`");
  });

  it('leaves out the barrels of a fixture package, whatever its manifest offers', async () => {
    const out = await barrels({
      ...INTERNAL,
      'packages/lib/__fixtures__/shop/package.json': JSON.stringify({ name: 'shop', main: 'index.ts' }),
      'packages/lib/__fixtures__/shop/index.ts': "export { till } from './till.js';\n",
      'packages/lib/__fixtures__/shop/till.ts': 'export const till = 1;\n',
      'packages/lib/__fixtures__/shop/use.ts': "import { till } from './index.js';\nexport const used = till;\n",
    });
    expect(out).not.toContain('__fixtures__');
    expect(out).toContain('1 barrel of a fixture package is left out');
    expect((await run(['ask', 'barrels', '--from', 'packages/lib/__fixtures__/shop/index.ts'])).err).toContain('is in a fixture package');
  });

  it('leaves out a barrel git marks generated, since whether an entry publishes it is not kept', async () => {
    const out = await barrels({
      ...INTERNAL,
      '.gitattributes': '**/made/** linguist-generated\n',
      'packages/lib/src/made/index.ts': "export { addTax } from '../internal/math.js';\n",
      'packages/lib/src/total.ts': "import { addTax } from './made/index.js';\nexport const total = addTax(2);\n",
    });
    expect(out).not.toMatch(/^packages\/lib\/src\/made/mu);
    expect(out).toContain('1 barrel git marks generated is left out');
    expect((await run(['ask', 'barrels', '--from', 'packages/lib/src/made/index.ts'])).err).toContain('is marked generated for git');
  });

  it('says a listed barrel may be published where its package declares an entry that leads to no source file', async () => {
    const out = await barrels({
      ...INTERNAL,
      'packages/bundled/package.json': JSON.stringify({ name: '@acme/bundled', exports: { '.': './dist/index.js' } }),
      'packages/bundled/src/index.ts': "export { q } from './q.js';\n",
      'packages/bundled/src/q.ts': 'export const q = 1;\n',
    });
    const maybe = 'its package declares an entry that leads to no source file here, so it may be published';
    expect(paragraph(out, /^packages\/bundled\/src\/index\.ts/u)).toContain(maybe);
    expect(paragraph(out, /^packages\/lib\/src\/internal\/index\.ts/u)).not.toContain(maybe);
  });

  it('says so where another entry of the package does lead to a source file, and not for an entry that is no code', async () => {
    const out = await barrels({
      ...INTERNAL,
      'packages/partly/package.json': JSON.stringify({ name: '@acme/partly', exports: { '.': './src/main.ts', './inner': './dist/inner.js' } }),
      'packages/partly/src/main.ts': "import { q } from './inner/index.js';\nexport const main = q;\n",
      'packages/partly/src/inner/index.ts': "export { q } from './q.js';\n",
      'packages/partly/src/inner/q.ts': 'export const q = 1;\n',
      'packages/styled/package.json': JSON.stringify({ name: '@acme/styled', exports: { '.': './src/main.ts', './package.json': './package.json', './theme.css': './dist/theme.css' } }),
      'packages/styled/src/main.ts': "import { q } from './inner/index.js';\nexport const main = q;\n",
      'packages/styled/src/inner/index.ts': "export { q } from './q.js';\n",
      'packages/styled/src/inner/q.ts': 'export const q = 1;\n',
    });
    const maybe = 'its package declares an entry that leads to no source file here, so it may be published';
    expect(paragraph(out, /^packages\/partly\/src\/inner\/index\.ts/u)).toContain(maybe);
    expect(paragraph(out, /^packages\/styled\/src\/inner\/index\.ts/u)).not.toContain(maybe);
  });

  it('names the line of each `export … from`, where one file has several of one barrel', async () => {
    const out = await barrels({
      ...INTERNAL,
      'packages/lib/src/passes.ts': "export const own = 1;\nexport { addTax } from './internal/index.js';\nexport { price } from './internal/index.js';\nexport * as all from './internal/index.js';\n",
    });
    expect(out).toContain('packages/lib/src/passes.ts:2  addTax → packages/lib/src/internal/math.ts, passed on');
    expect(out).toContain('packages/lib/src/passes.ts:3  price → packages/lib/src/internal/deep/format.ts as formatPrice, passed on');
    expect(out).toContain('packages/lib/src/passes.ts:4  the whole module, passed on as all');
  });

  it('reads an import of a type alone as that type, not as a load for its effect', async () => {
    const out = await barrels({
      'packages/lib/src/types/index.ts': "export type { Tax } from './tax.js';\n",
      'packages/lib/src/types/tax.ts': 'export type Tax = number;\n',
      'packages/lib/src/typed.ts': "import { type Tax } from './types/index.js';\nexport const typed: Tax = 1;\n",
    }, '--from', 'packages/lib/src/types/index.ts');
    expect(out).toContain('packages/lib/src/typed.ts:1  Tax → packages/lib/src/types/tax.ts');
    expect(out).not.toContain('for its effect');
  });

  it('stops at the first module that does more than hand names on, since a rewrite past it would no longer load it', async () => {
    const out = await barrels({
      'packages/lib/src/set/index.ts': "export { store } from './configured.js';\nexport { far } from './far.js';\nexport { deep } from './loads.js';\n",
      'packages/lib/src/set/configured.ts': "import { store } from './store.js';\nconst plugin = 'p';\nstore.push(plugin);\nexport { store };\n",
      'packages/lib/src/set/store.ts': 'export const store: string[] = [];\n',
      'packages/lib/src/set/far.ts': "import far from '@acme/far';\nconst options = {};\nfar.init(options);\nexport { far };\n",
      'packages/lib/src/set/loads.ts': "import './setup.js';\nexport { deep } from './deep.js';\n",
      'packages/lib/src/set/setup.ts': 'globalThis.name = "set";\n',
      'packages/lib/src/set/deep.ts': 'export const deep = 1;\n',
      'packages/lib/src/main.ts': "import { deep, far, store } from './set/index.js';\nexport const main = [deep, far, store];\n",
    }, '--from', 'packages/lib/src/set/index.ts');
    expect(out.split('\n').filter((line) => line.includes('main.ts')).map((line) => line.trim()).sort()).toEqual([
      'packages/lib/src/main.ts:1  deep → packages/lib/src/set/loads.ts',
      'packages/lib/src/main.ts:1  far → packages/lib/src/set/far.ts',
      'packages/lib/src/main.ts:1  store → packages/lib/src/set/configured.ts',
    ]);
  });

  it('stops at a barrel that uses an import itself, or that its package declares to have side effects', async () => {
    const out = await barrels({
      'packages/setup/package.json': JSON.stringify({ name: '@acme/setup', sideEffects: ['./src/loud/index.ts'] }),
      'packages/setup/src/index.ts': "export { quiet } from './quiet/index.js';\nexport { loud } from './loud/index.js';\nexport { calm } from './calm/index.js';\nexport { registry } from './named/index.js';\n",
      'packages/setup/src/named/index.ts': "import { registry } from '../registry.js';\nregistry.push('named');\nexport { registry };\n",
      'packages/setup/src/quiet/index.ts': "import { registry } from '../registry.js';\nregistry.push('quiet');\nexport { quiet } from './quiet.js';\n",
      'packages/setup/src/quiet/quiet.ts': 'export const quiet = 1;\n',
      'packages/setup/src/loud/index.ts': "export { loud } from './loud.js';\n",
      'packages/setup/src/loud/loud.ts': 'export const loud = 1;\n',
      'packages/setup/src/calm/index.ts': "import { calm } from './calm.js';\nexport { calm };\n",
      'packages/setup/src/calm/calm.ts': 'export const calm = 1;\n',
      'packages/setup/src/registry.ts': 'export const registry: string[] = [];\n',
      'packages/setup/src/main.ts': "import { calm, loud, quiet, registry } from './index.js';\nexport const main = [calm, loud, quiet, registry];\n",
    }, '--from', 'packages/setup/src');
    expect(out.split('\n').filter((line) => line.includes('main.ts')).map((line) => line.trim()).sort()).toEqual([
      'packages/setup/src/main.ts:1  calm → packages/setup/src/calm/calm.ts',
      'packages/setup/src/main.ts:1  loud → packages/setup/src/loud/index.ts',
      'packages/setup/src/main.ts:1  quiet → packages/setup/src/quiet/index.ts',
      'packages/setup/src/main.ts:1  registry → packages/setup/src/named/index.ts',
    ]);
    expect(paragraph(out, /^packages\/setup\/src\/named\/index\.ts/u)).toContain('also loads `../registry.js` for itself');
    expect(paragraph(out, /^packages\/setup\/src\/quiet\/index\.ts/u)).toContain('also loads `../registry.js` for itself');
    expect(paragraph(out, /^packages\/setup\/src\/calm\/index\.ts/u)).not.toContain('for itself');
  });

  it('follows the way a name takes, where the barrel also stars an outside module', async () => {
    const out = await barrels({
      'packages/lib/src/round/index.ts': "export { y as x } from './g.js';\nexport * from './g.js';\nexport * from '@acme/far';\n",
      'packages/lib/src/round/g.ts': "export { z as y } from './index.js';\n",
      'packages/lib/src/rounds.ts': "import { x } from './round/index.js';\nexport const rounds = x;\n",
    }, '--from', 'packages/lib/src/round/index.ts');
    expect(out).toContain("packages/lib/src/rounds.ts:1  x → '@acme/far' as z");
  });

  it('says a namespace a barrel exports is the whole module', async () => {
    const out = await barrels({
      'packages/lib/src/spaces/index.ts': "export * as shapes from './shapes.js';\n",
      'packages/lib/src/spaces/shapes.ts': 'export const square = 1;\n',
      'packages/lib/src/spaced.ts': "import { shapes } from './spaces/index.js';\nexport const spaced = shapes.square;\n",
    }, '--from', 'packages/lib/src/spaces/index.ts');
    expect(out).toContain('packages/lib/src/spaced.ts:1  shapes → the whole of packages/lib/src/spaces/shapes.ts');
  });

  it('leaves out of an `export *` a name another star of the same file disagrees on', async () => {
    const out = await barrels({
      'packages/lib/src/in/index.ts': "export { x, ok } from './one.js';\n",
      'packages/lib/src/in/one.ts': 'export const x = 1;\nexport const ok = 1;\n',
      'packages/lib/src/two.ts': 'export const x = 2;\n',
      'packages/lib/src/pass.ts': "export * from './in/index.js';\nexport * from './two.js';\n",
    }, '--from', 'packages/lib/src/in/index.ts');
    expect(out).toContain('packages/lib/src/pass.ts:1  ok → packages/lib/src/in/one.ts, passed on by `export *`');
    expect(out).not.toContain('pass.ts:1  x →');
  });

  it('lists a name once where its importer exports the import again', async () => {
    const out = await barrels({ ...INTERNAL, 'packages/lib/src/again.ts': "import { addTax } from './internal/index.js';\nexport { addTax };\nexport const again = 1;\n" });
    expect(out.match(/again\.ts:\d+ {2}addTax/gu)).toEqual(['again.ts:1  addTax']);
  });

  it('names the package a name comes from, as the last file of its own package writes it', async () => {
    const said = await barrels({
      'packages/lib/src/outside/index.ts': "export { slug as slugged } from './inner.js';\nexport { readFile } from 'node:fs/promises';\n",
      'packages/lib/src/outside/inner.ts': "export { slug } from '@acme/lib-exports';\n",
      'packages/lib/src/page.ts': "import { readFile, slugged } from './outside/index.js';\nexport const page = [readFile, slugged];\n",
    }, '--from', 'packages/lib/src/outside/index.ts');
    expect(said).toContain("packages/lib/src/page.ts:1  readFile → 'node:fs/promises'");
    expect(said).toContain("packages/lib/src/page.ts:1  slugged → '@acme/lib-exports' as slug");
  });

  it('lists an import a component file writes, and names a component by its file, whose default export is the compiler\'s', async () => {
    const component = (script: string): string => `<template><p /></template>\n\n<script setup lang="ts">\n${script}\n</script>\n`;
    const out = await barrels({
      'packages/lib/src/ui/index.ts': "export { default as Card } from './Card.vue';\nexport { default as Hello } from './Hello.svelte';\nexport { greet } from './greet.js';\n",
      'packages/lib/src/ui/Card.vue': `<script lang="ts">\nexport interface Props { shown: boolean }\n</script>\n${component('const shown = 1;')}`,
      'packages/lib/src/ui/Hello.svelte': "<script module>\nexport { greet } from './greet.js';\n</script>\n<p>hi</p>\n",
      'packages/lib/src/ui/greet.ts': 'export const greet = 1;\n',
      'packages/lib/src/Page.vue': component("import { Card, Hello, greet } from './ui/index.js';"),
    });
    const said = paragraph(out, /^packages\/lib\/src\/ui\/index\.ts/u);
    expect(said).toContain('packages/lib/src/Page.vue:4  Card → packages/lib/src/ui/Card.vue as default');
    expect(said).toContain('packages/lib/src/Page.vue:4  Hello → packages/lib/src/ui/Hello.svelte as default');
    expect(said).toContain('packages/lib/src/Page.vue:4  greet → packages/lib/src/ui/greet.ts');
    expect(out).not.toMatch(/^packages\/lib\/src\/ui\/Hello\.svelte/mu);
  });

  it('says a name two stars could hold cannot be told', async () => {
    const said = await barrels({
      'packages/lib/src/either/index.ts': "export * from 'left';\nexport * from 'right';\n",
      'packages/lib/src/either.ts': "import { which } from './either/index.js';\nexport const either = which;\n",
    }, '--from', 'packages/lib/src/either');
    expect(said).toContain('packages/lib/src/either.ts:1  which → cannot be told from the source');
  });

  it('cuts the imports of a barrel at the limit, and names the question that shows the rest', async () => {
    const out = await barrels(INTERNAL, '--limit', '1', '--from', 'packages/lib/src/internal/index.ts');
    expect(out).toContain('  1 more not shown: `variance ask barrels --from packages/lib/src/internal/index.ts --limit 2`');
  });

  it('refuses a file that is published, one that is no barrel, and a path that holds no code', async () => {
    await barrels(INTERNAL);
    expect((await run(['ask', 'barrels', '--from', 'packages/lib/src/index.ts'])).err).toContain('packages/lib/src/index.ts is published by an entry of its package');
    expect((await run(['ask', 'barrels', '--from', 'packages/lib/src/cart.ts'])).err).toContain('packages/lib/src/cart.ts is no barrel');
    expect((await run(['ask', 'barrels', '--from', 'packages/none'])).err).toContain('holds no JavaScript or TypeScript file at packages/none');
  });

  it('refuses where nothing says what the packages publish, rather than list a published barrel', async () => {
    await barrels(INTERNAL);
    rmSync(`${sourceIndexPath(process.cwd())}.map.state`);
    const asked = await run(['ask', 'barrels']);
    expect(asked.out).toBe('');
    expect(asked.err).toContain('is not kept beside its source index: `variance index` derives it in a checkout git lists');
  });
});
