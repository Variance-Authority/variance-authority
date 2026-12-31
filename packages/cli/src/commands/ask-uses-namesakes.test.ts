import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask uses` over a name several files declare. Each declaration is
 * another thing, so the answer names every one of them, the first answered in
 * full and each other one on a line with how many places import it, and
 * `--file`, the file one declares it in, answers for that declaration alone.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-namesakes-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

// `greet` is published from `greet.ts`, exported unpublished from `other.ts`, and kept to itself in `kept.ts`.
const NAMESAKES = {
  'packages/lib/src/other.ts': 'export const greet = 1;\n',
  'packages/lib/src/unrelated.ts': "import { greet } from './other.js';\nexport const unrelated = greet;\n",
  'packages/lib/src/kept.ts': 'function greet(): number {\n  return 2;\n}\nexport const kept = greet();\n',
};

async function uses(...more: readonly string[]): Promise<string> {
  const { code, out, err } = await run(['ask', 'uses', '--name', 'greet', ...more]);
  expect(err).toBe('');
  expect(code).toBe(EXIT_CLEAN);
  return out;
}

// `Reach` is published by `@acme/a`, and exported by a file of `@acme/h` that its entry does not open.
const REACH = {
  'packages/a/package.json': JSON.stringify({ name: '@acme/a', type: 'module', exports: { '.': './src/index.ts' } }),
  'packages/a/src/index.ts': '/** How far a signal travels, in metres. */\nexport interface Reach { readonly metres: number; }\n',
  'packages/h/package.json': JSON.stringify({ name: '@acme/h', type: 'module', exports: { '.': './src/index.ts' }, dependencies: { '@acme/a': '*' } }),
  'packages/h/src/reach.ts': '/** How many hops a message may still take. */\nexport type Reach = number;\n',
  'packages/h/src/index.ts':
    "import type { Reach as Far } from '@acme/a';\nimport type { Reach } from './reach.js';\nexport const hops: Reach = 3;\nexport const far: Far = { metres: 1 };\n",
};

/** `variance ask uses --name Reach` straight after each of three `variance index` runs, its generation's stamp cut. */
async function afterEachIndex(): Promise<readonly string[]> {
  const answers: string[] = [];
  for (let runs = 0; runs < 3; runs += 1) {
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const { code, out, err } = await run(['ask', 'uses', '--name', 'Reach']);
    expect(err).toBe('');
    expect(code).toBe(EXIT_CLEAN);
    answers.push(out.replace(/^Snapshot .*$/m, ''));
  }
  return answers;
}

describe('variance ask uses after `variance index` ran again', () => {
  it('names an exported namesake of a published name each time', async () => {
    checkout(REACH);

    const [first, second, third] = await afterEachIndex();
    expect(first).toMatch(/^ {2}packages\/h\/src\/reach\.ts:2, exported without being published, imported in 1 place$/m);
    expect(first).not.toMatch(/^packages\/h\/src\/index\.ts:2 /m);
    expect(first).toContain('`--file`, the file one of them is declared in, answers for that declaration alone.');
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it('names a namesake published only inside `export * as ns` each time', async () => {
    checkout({ ...REACH, 'packages/h/src/index.ts': "export * as ns from './reach.js';\n" });

    const [first, second, third] = await afterEachIndex();
    expect(first).toContain('packages/h/src/reach.ts:2');
    expect(first).toContain('`--file`, the file one of them is declared in, answers for that declaration alone.');
    expect(second).toBe(first);
    expect(third).toBe(first);
  });
});

describe('variance ask uses over a name several files declare', () => {
  it('names an exported namesake of a published name and how to ask for it alone', async () => {
    checkout(NAMESAKES);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await uses();
    expect(out).toMatch(/^apps\/app\/src\/hello\.ts:1 — @acme\/app; used on line 2$/m);
    expect(out).toMatch(/^ {2}packages\/lib\/src\/other\.ts:1, exported without being published, imported in 1 place$/m);
    expect(out).toMatch(/^`greet` \[function\] is declared, not exported, at packages\/lib\/src\/kept\.ts:1/m);
    expect(out).toContain('`--file`, the file one of them is declared in, answers for that declaration alone.');
  });

  it('names every other declaration by file and line under its headline, each with how many places import it, before any site', async () => {
    checkout({
      ...NAMESAKES,
      'packages/second/package.json': JSON.stringify({ name: '@acme/second', exports: { '.': './src/index.ts' } }),
      'packages/second/src/index.ts': 'export const greet = 2;\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await uses();
    const [headline, ...rest] = out.split('\n');
    expect(headline).toMatch(/^`greet` \[function\] is imported in 1 place, .*packages\/lib\/src\/greet\.ts:\d+\.$/);
    expect(rest.slice(0, 4)).toEqual([
      'It is declared 3 more times, each another thing:',
      '  packages/second/src/index.ts:1, published by @acme/second, imported nowhere',
      '  packages/lib/src/other.ts:1, exported without being published, imported in 1 place',
      '  packages/lib/src/kept.ts:1, not exported',
    ]);
    // Only the first is answered in full: no other exported one gets a section of its own.
    expect(out).not.toContain('which is another declaration');
    expect(out).toContain('`--file`, the file one of them is declared in, answers for that declaration alone.');
  });

  it('names a member by the name with the other declarations under its headline', async () => {
    checkout({ 'packages/lib/src/shape.ts': 'export interface Shape {\n  greet(): void;\n}\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const [, ...rest] = (await uses()).split('\n');
    expect(rest.slice(0, 2)).toEqual(['It is declared once more, as another thing, answered below:', '  packages/lib/src/shape.ts:2, a member of `Shape`']);
  });

  it('keeps the headline of a name one file declares', async () => {
    checkout({});
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const [headline, ...rest] = (await uses()).split('\n');
    expect(headline).toMatch(/^`greet` \[function\] is imported in 1 place, from another package\.$/);
    expect(rest[0]).toMatch(/^How the 1 source file /);
    expect(rest[rest.indexOf('') + 1]).toMatch(/^Path order; /);
  });

  it('counts the imports of an exported namesake on its line, and lists them only under `--file`', async () => {
    checkout(NAMESAKES);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await uses();
    expect(out).toMatch(/^ {2}packages\/lib\/src\/other\.ts:1, exported without being published, imported in 1 place$/m);
    expect(out).not.toMatch(/unrelated\.ts/);
    const alone = await uses('--file', 'packages/lib/src/other.ts');
    expect(alone).toMatch(/^packages\/lib\/src\/unrelated\.ts:1; used on line 2$/m);
  });

  it('keeps the importers of a folded namesake in the files its answer hands on', async () => {
    checkout(NAMESAKES);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    // The line counts `unrelated.ts`, so a question crossing the answer's files still finds it.
    const { code, out } = await run(['ask', 'intersection', 'uses --name greet', 'discover --path unrelated']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('1 file in all of them:');
    expect(out).toMatch(/^packages\/lib\/src\/unrelated\.ts — /m);
  });

  it('counts the imports of a published namesake on its line, and lists them apart under `--file`', async () => {
    checkout({
      'packages/second/package.json': JSON.stringify({ name: '@acme/second', exports: { '.': './src/index.ts' } }),
      'packages/second/src/index.ts': 'export const greet = 2;\n',
      'apps/app/src/second.ts': "import { greet } from '@acme/second';\nexport const second = greet;\n",
      'apps/app/src/second-whole.ts': "import * as second from '@acme/second';\nexport const modules = [second];\n",
      'apps/app/src/again.ts': "import { greet } from '@acme/lib';\nexport const again = greet;\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await uses();
    expect(out).toMatch(/^apps\/app\/src\/hello\.ts:1 — @acme\/app; used on line 2$/m);
    // The module passed on whole may read the name, and is no place that imports it.
    expect(out).toMatch(/^ {2}packages\/second\/src\/index\.ts:1, published by @acme\/second, imported in 1 place, and 1 more may read it$/m);
    expect(out).not.toMatch(/second\.ts|second-whole\.ts/);
    const alone = await uses('--file', 'packages/second/src/index.ts');
    expect(alone).toMatch(/^`greet`(?: \[[^\]]+\])? is imported in 1 place, from another package\. 1 more passes the module on whole, where this reading does not follow it, and may read `greet`\.$/m);
    expect(alone).toMatch(/^apps\/app\/src\/second\.ts:1 — @acme\/app; used on line 2$/m);
    expect(alone).not.toMatch(/hello\.ts/);
  });

  it('says a namesake only a module passed on whole reaches may be read, not that nothing imports it', async () => {
    checkout({
      'packages/second/package.json': JSON.stringify({ name: '@acme/second', exports: { '.': './src/index.ts' } }),
      'packages/second/src/index.ts': 'export const greet = 2;\n',
      'apps/app/src/second-whole.ts': "import * as second from '@acme/second';\nexport const modules = [second];\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect(await uses()).toMatch(/^ {2}packages\/second\/src\/index\.ts:1, published by @acme\/second, imported by name nowhere, and 1 place may read it$/m);
  });

  it('names the published declaration it answers first when another shares its name', async () => {
    checkout({
      'packages/second/package.json': JSON.stringify({ name: '@acme/second', exports: { '.': './src/index.ts' } }),
      'packages/second/src/index.ts': 'export const greet = 2;\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const [headline] = (await uses()).split('\n');
    expect(headline).toMatch(/^`greet` \[function\] is imported in 1 place, from another package, published by @acme\/lib, declared at packages\/lib\/src\/greet\.ts:\d+\.$/);
  });

  it('answers in full the published declaration most places import, and folds the other', async () => {
    checkout({
      'packages/second/package.json': JSON.stringify({ name: '@acme/second', exports: { '.': './src/index.ts', './more': './src/more.ts' } }),
      'packages/second/src/index.ts': 'export const greet = 2;\n',
      'packages/second/src/more.ts': "export { greet } from './index.js';\n",
      'apps/app/src/second.ts': "import { greet } from '@acme/second';\nexport const second = greet;\n",
      'apps/app/src/more.ts': "import { greet } from '@acme/second/more';\nexport const more = greet;\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const [headline, ...rest] = (await uses()).split('\n');
    expect(headline).toMatch(/^`greet` \[const\] is imported in 2 places, all from other packages, published by @acme\/second, @acme\/second\/more,/);
    expect(rest).toContain('  packages/lib/src/greet.ts:1, published by @acme/lib, imported in 1 place');
  });

  it('names the published declaration it answers first when a kept one shares its name', async () => {
    checkout({ 'packages/lib/src/kept.ts': NAMESAKES['packages/lib/src/kept.ts'] });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const [headline] = (await uses()).split('\n');
    expect(headline).toMatch(/^`greet` \[function\] is imported in 1 place, from another package, published by @acme\/lib, declared at packages\/lib\/src\/greet\.ts:\d+\.$/);
  });

  it('names the published declaration nothing imports when another shares its name', async () => {
    checkout({
      'apps/app/src/hello.ts': 'export const hello = 1;\n',
      'packages/second/package.json': JSON.stringify({ name: '@acme/second', exports: { '.': './src/index.ts' } }),
      'packages/second/src/index.ts': 'export const greet = 2;\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const [headline, ...rest] = (await uses()).split('\n');
    expect(headline).toMatch(/^`greet` \[function\] is published by @acme\/lib, declared at packages\/lib\/src\/greet\.ts:\d+, and nothing in this workspace imports it; /);
    expect(rest.slice(0, 2)).toEqual(['It is declared once more, as another thing:', '  packages/second/src/index.ts:1, published by @acme/second, imported nowhere']);
  });

  it('answers a value and a type one file declares under one name as one declaration', async () => {
    checkout({
      'packages/second/package.json': JSON.stringify({ name: '@acme/second', exports: { '.': './src/index.ts' } }),
      'packages/second/src/index.ts': 'export const greet = 2;\nexport type greet = number;\n',
      'apps/app/src/second.ts': "import { greet } from '@acme/second';\nexport const second = greet;\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect((await uses()).match(/^ {2}packages\/second\/src\/index\.ts:1, .*, imported in 1 place$/gm)).toHaveLength(1);
    expect((await uses('--file', 'packages/second/src/index.ts')).match(/^apps\/app\/src\/second\.ts:1 /gm)).toHaveLength(1);
  });

  it('answers for the published declaration alone when `--file` names its file', async () => {
    checkout(NAMESAKES);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await uses('--file', 'packages/lib/src/greet.ts');
    expect(out).toMatch(/^apps\/app\/src\/hello\.ts:1 — @acme\/app; used on line 2$/m);
    expect(out).not.toContain('It is declared');
    expect(out).not.toMatch(/other\.ts|unrelated\.ts|kept\.ts/);
  });

  it('answers for an exported namesake of a published name when `--file` names its file', async () => {
    checkout(NAMESAKES);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await uses('--file', 'packages/lib/src/other.ts');
    expect(out).toMatch(/^packages\/lib\/src\/unrelated\.ts:1; used on line 2$/m);
    expect(out).not.toMatch(/hello\.ts|kept\.ts/);
  });

  it('answers for a declaration its file keeps when `--file` names that file', async () => {
    checkout(NAMESAKES);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const out = await uses('--file', 'packages/lib/src/kept.ts');
    expect(out).toMatch(/^`greet` \[function\] is declared, not exported, at packages\/lib\/src\/kept\.ts:1/m);
    expect(out).toMatch(/^Used in packages\/lib\/src\/kept\.ts — @acme\/lib, which declares it:\n\n {2}4$/m);
    expect(out).not.toMatch(/hello\.ts|other\.ts|unrelated\.ts/);
  });

  it('names every declaration when `--file` names a file that declares none', async () => {
    checkout(NAMESAKES);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    // A file that declares nothing by the name is found nothing for, which is an answer, not a refusal.
    expect(await uses('--file', 'packages/lib/src/unrelated.ts')).toContain(
      '`greet` is not declared in packages/lib/src/unrelated.ts; it is declared in packages/lib/src/greet.ts, packages/lib/src/kept.ts and packages/lib/src/other.ts.',
    );
  });

  it('answers for the declaration a barrel passes on when `--file` names the barrel', async () => {
    checkout({
      'packages/kit/src/ui/index.ts': "export { Button } from './Button.js';\n",
      'apps/app/src/barreled.ts': "import { Button } from '@acme/kit/src/ui/index';\nexport const barreled = Button('b');\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'Button', '--file', 'packages/kit/src/ui/index.ts']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out.split('\n')[0]).toContain('exported at packages/kit/src/ui/Button.ts:1');
    // The import by path of the declaration is a use of it, and so is the one through the barrel.
    expect(out).toMatch(/^apps\/app\/src\/checkout\.ts:2 — @acme\/app, by path from @acme\/kit\/src\/ui\/Button; used on line 3$/m);
    expect(out).toMatch(/^apps\/app\/src\/barreled\.ts:1 — @acme\/app, by path from @acme\/kit\/src\/ui\/index; used on line 2$/m);
  });

  it('answers for the members one file declares when `--file` names it', async () => {
    checkout({
      'packages/kit/src/tree.ts': 'export interface Tree {\n  has(key: string): boolean;\n}\n',
      'packages/kit/src/bag.ts': 'export interface Bag {\n  has(key: string): boolean;\n}\n',
      'apps/app/src/tree-use.ts': "import type { Tree } from '@acme/kit/src/tree';\nexport const inTree = (tree: Tree): boolean => tree.has('a');\n",
      'apps/app/src/bag-use.ts': "import type { Bag } from '@acme/kit/src/bag';\nexport const inBag = (bag: Bag): boolean => bag.has('a');\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'has', '--file', 'packages/kit/src/tree.ts']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^packages\/kit\/src\/tree\.ts:2 — Tree$/m);
    expect(out).toMatch(/^apps\/app\/src\/tree-use\.ts:2 — @acme\/app, read$/m);
    expect(out).not.toMatch(/bag/);
  });
});
