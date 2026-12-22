import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, commit, paragraph, run } from './ask-packages.fixture.js';

/**
 * `variance ask` over the shape a large monorepo's internal libraries take: a
 * package that writes `main` and no `exports`, another whose `exports` opens
 * only `.`, two that declare no entry at all — one public, one private — and a
 * private app that imports files of all four across the package boundary. With
 * no `exports` the first package opened nothing, so it went missing from `ask
 * packages` with every import of it, and a name its `main` publishes was refused
 * as unpublished. A package that declares no entry is a folder every consumer
 * imports files of by path, and every import of one was dropped. `ask packages`
 * counts those imports per package; `ask entrypoint --package` counts the ones
 * into one per file, and the ones written as one specifier per name.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-deep-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

/** A published package whose `main` names a file the checkout does not hold, and an import of one of its files. */
const GONE = {
  'packages/gone/package.json': JSON.stringify({ name: '@acme/gone', main: 'target/index.js' }),
  'packages/gone/src/hush.ts': 'export const hush = (text: string): string => text;\n',
  'apps/app/src/hushed.ts': "import { hush } from '@acme/gone/src/hush';\nexport const hushed = hush('quiet');\n",
  'apps/app/src/entered.ts': "import { hush } from '@acme/gone';\nexport const entered = hush('loud');\n",
};

/**
 * A published package, not built, whose tsconfig takes `outDir` and `rootDir` from the base it extends, beside
 * one that publishes a wildcard, which makes the native index hand the whole workspace to this command.
 */
const INHERITED = {
  'packages/built/package.json': JSON.stringify({
    name: '@acme/built',
    exports: { '.': './dist/index.js', './typed': { types: './dist/typed.d.ts' } },
  }),
  'packages/built/tsconfig.json': JSON.stringify({ extends: './tsconfig.build.json' }),
  'packages/built/tsconfig.build.json': JSON.stringify({ compilerOptions: { outDir: './dist', rootDir: './src' } }),
  'packages/built/src/index.ts': 'export const plank = 1;\n',
  'packages/built/src/typed.ts': 'export const nail = 2;\n',
  'packages/wild/package.json': JSON.stringify({ name: '@acme/wild', exports: { './*': './src/*.ts' } }),
  'packages/wild/src/oak.ts': 'export const oak = 3;\n',
};

/** A published package that declares its entry by `typings` alone, naming a declaration file the checkout does not hold. */
const TYPED = {
  'packages/typed/package.json': JSON.stringify({ name: '@acme/typed', typings: 'dist/index.d.ts' }),
  'packages/typed/src/shout.ts': 'export const shout = (text: string): string => text;\n',
  'apps/app/src/typed.ts': "import { shout } from '@acme/typed';\nexport const typed = shout('hey');\n",
};

describe('variance ask over a private app that reaches into another package', () => {
  it('lists a package published by `main` alone, and counts the deep imports into either package', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'packages']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^@acme\/lib — 1 names?, 1 imported elsewhere/m);
    expect(out).toMatch(/^@acme\/lib-exports — 1 names?, 0 imported elsewhere/m);
    expect(out).not.toMatch(/^@acme\/app/m);
    expect(out).toMatch(/3 imports reach past a published entrypoint/);
    expect(out).toMatch(/^ {2}@acme\/lib — 2 imports$/m);
    expect(out).toMatch(/^ {2}@acme\/lib-exports — 1 import$/m);
    expect(out).not.toContain('apps/app/src/');
  });

  it('counts the deep imports into one package per file when `entrypoint --package` names it, and per name for one specifier', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const lib = await run(['ask', 'entrypoint', '--package', '@acme/lib']);
    expect(lib.code).toBe(EXIT_CLEAN);
    expect(lib.out).toMatch(/^ {2}@acme\/lib\/src\/internal\/math — 1 name, imported by 1 file$/m);
    expect(lib.out).toMatch(/^ {2}@acme\/lib\/src\/internal\/deep\/format — 1 name, imported by 1 file$/m);
    expect(lib.out).not.toContain('apps/app/src/');
    expect(lib.out).not.toContain('clamp');

    const math = await run(['ask', 'entrypoint', '--package', '@acme/lib/src/internal/math']);
    expect(math.code).toBe(EXIT_CLEAN);
    expect(math.out).toMatch(/^ {2}addTax — imported by 1 file$/m);
    expect(math.out).not.toContain('apps/app/src/');
    expect(math.out).toMatch(/^ {2}variance ask uses --name addTax --package @acme\/lib\/src\/internal\/math$/m);

    const exports = await run(['ask', 'entrypoint', '--package', '@acme/lib-exports/src/internal/clamp']);
    expect(exports.code).toBe(EXIT_CLEAN);
    expect(exports.out).toMatch(/^ {2}clamp — imported by 1 file$/m);
  });

  it('answers for a name the package publishes by `main`, where it is declared and who imports it', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const symbol = await run(['ask', 'symbol', '--name', 'greet']);
    expect(symbol.code).toBe(EXIT_CLEAN);
    expect(symbol.out).toContain("import { greet } from '@acme/lib';");
    expect(symbol.out).toContain('declared at packages/lib/src/greet.ts:1');
    expect(symbol.out).toContain(
      '`variance ask uses` names the 1 place that imports this, from another package, nearest to a file you name first.',
    );

    const uses = await run(['ask', 'uses', '--name', 'greet']);
    expect(uses.code).toBe(EXIT_CLEAN);
    expect(uses.out).toContain('apps/app/src/hello.ts:1 — @acme/app');
  });

  it('answers `uses` for a name exported and not published, listing the imports the index resolved to its file', async () => {
    checkout({ 'packages/lib/src/internal/rounded.ts': "import { roundTax } from './math.js';\nexport const rounded = roundTax(2);\n" });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'roundTax']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('`roundTax` [const] is imported in 1 place, inside @acme/lib, and no entry publishes it; it is exported at packages/lib/src/internal/math.ts:5.');
    expect(out).toMatch(/^packages\/lib\/src\/internal\/rounded\.ts:1; used on line 2$/m);
  });

  it('answers `uses` for a name exported and not published that nothing imports, saying so', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'roundTax']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(
      '`roundTax` [const] is exported, without being published, at packages/lib/src/internal/math.ts:5, and nothing in this workspace imports it; a namespace imported by name that goes somewhere whole and, outside Rust, a call through a qualified path are not counted.',
    );
  });

  it('answers `symbol` for a name exported and not published: what it is, where it is declared, and who imports it', async () => {
    checkout({ 'packages/lib/src/internal/rounded.ts': "import { roundTax } from './math.js';\nexport const rounded = roundTax(2);\n" });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'symbol', '--name', 'roundTax']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('exported, without being published, at packages/lib/src/internal/math.ts:5 by @acme/lib');
    expect(out).toContain('roundTax [const]\n');
    expect(out).toContain('const roundTax = (amount: number): number =>');
    expect(out).not.toContain('export const roundTax');
    expect(out).toMatch(/Imported in 1 place\b/);
  });

  it('answers `symbol` for two unpublished exports of one name, each with the imports of its own file', async () => {
    checkout({
      'packages/lib/src/internal/rounded.ts': "import { roundTax } from './math.js';\nexport const rounded = roundTax(2);\n",
      'packages/kit/src/money/round.ts': 'export const roundTax = (amount: number): number => Math.round(amount);\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'symbol', '--name', 'roundTax']);
    expect(code).toBe(EXIT_CLEAN);
    expect(paragraph(out, /^roundTax \[const\]\nexported, without being published, at packages\/lib\//)).toMatch(/Imported in 1 place\b/);
    expect(paragraph(out, /^roundTax \[const\]\nexported, without being published, at packages\/kit\//)).toContain(
      'Nothing in this workspace imports it; a namespace imported by name that goes somewhere whole and, outside Rust, a call through a qualified path are not counted.',
    );

    const uses = await run(['ask', 'uses', '--name', 'roundTax']);
    // Each declaration is counted with its own imports, never one count for both; the one imported leads.
    expect(uses.out).toMatch(/^`roundTax` \[const\] is imported in 1 place, inside @acme\/lib, and no entry publishes it; it is exported at packages\/lib\/src\/internal\/math\.ts:5\.$/m);
    expect(uses.out).toMatch(/^ {2}packages\/kit\/src\/money\/round\.ts:1, exported without being published, imported nowhere$/m);
    const lib = (await run(['ask', 'uses', '--name', 'roundTax', '--file', 'packages/lib/src/internal/math.ts'])).out;
    expect(lib).toMatch(/^packages\/lib\/src\/internal\/rounded\.ts:1; used on line 2$/m);
  });

  const TAXES = 'export const roundTax = (amount: number): number => amount;\nexport const rate = 1;\n';

  it('answers `symbol` and `uses` asked with the specifier of one file from the export in the file its imports resolved to', async () => {
    checkout({
      'packages/lib/src/other.ts': TAXES,
      // A directory beside a file of the same name: the file is what the specifier resolves to.
      'packages/lib/src/other/index.ts': TAXES,
      'packages/lib/src/tax/index.ts': TAXES,
      // Each specifier imported for another name, so what it resolved to is recorded.
      'apps/app/src/taxed.ts': [
        "import { rate } from '@acme/lib/src/other';",
        "import { rate as js } from '@acme/lib/src/other.js';",
        "import { rate as directory } from '@acme/lib/src/tax';",
        'export const taxed = rate + js + directory;',
        '',
      ].join('\n'),
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'symbol', '--name', 'roundTax', '--package', '@acme/lib/src/other']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('exported, without being published, at packages/lib/src/other.ts:1 by @acme/lib');
    expect(out).not.toContain('packages/lib/src/internal/math.ts');
    expect(out).not.toContain('packages/lib/src/other/index.ts');

    const directory = await run(['ask', 'symbol', '--name', 'roundTax', '--package', '@acme/lib/src/tax']);
    expect(directory.out).toContain('exported, without being published, at packages/lib/src/tax/index.ts:1 by @acme/lib');
    expect(directory.out).not.toContain('packages/lib/src/other');

    const uses = await run(['ask', 'uses', '--name', 'roundTax', '--package', '@acme/lib/src/other.js']);
    expect(uses.out).toContain('exported, without being published, at packages/lib/src/other.ts:1,');
    expect(uses.out).not.toContain('more.');

    const imported = await run(['ask', 'symbol', '--name', 'roundTax', '--package', '@acme/lib/src/internal/math']);
    expect(imported.out).toContain('exported, without being published, at packages/lib/src/internal/math.ts:5 by @acme/lib');
    expect(imported.out).not.toContain('packages/lib/src/other.ts');
  });

  it('answers `symbol` and `uses` asked with the specifier of one file nothing imports by saying the file is not known', async () => {
    // Which file a specifier names is the resolver's answer for one importer,
    // and with none there is no answer: `src/other` is not `src/other.ts` for
    // ending like it.
    checkout({ 'packages/lib/src/other.ts': 'export const roundTax = (amount: number): number => amount;\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    for (const verb of ['symbol', 'uses']) {
      const { code, out, err } = await run(['ask', verb, '--name', 'roundTax', '--package', '@acme/lib/src/other']);
      expect(err).toBe('');
      expect(code).toBe(EXIT_CLEAN);
      expect(out).toMatch(/^`roundTax` is not published by `@acme\/lib\/src\/other`; /u);
      expect(out).toContain('no import of `@acme/lib/src/other` in this workspace resolved to a file, so the file it names is not known');
    }
  });

  it('leaves out the line of an unpublished export the checkout has since rewritten', async () => {
    const root = checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    writeFileSync(join(root, 'packages/lib/src/internal/math.ts'), 'export function addTax(amount: number): number {\n  return amount;\n}\n\nexport const unrelated = 1;\n');

    const { code, out } = await run(['ask', 'symbol', '--name', 'roundTax']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('exported, without being published, at packages/lib/src/internal/math.ts:5 by @acme/lib');
    expect(out).not.toContain('export const unrelated');
  });

  it('leaves out the line of an unpublished export the checkout has since rewritten, though it still spells the name', async () => {
    const file = 'packages/lib/src/internal/passes.ts';
    const root = checkout({ [file]: "export { passedOn } from 'not-installed';\n" });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    expect((await run(['ask', 'symbol', '--name', 'passedOn'])).out).toContain("export { passedOn } from 'not-installed';");
    writeFileSync(join(root, file), '// passedOn went elsewhere\n');

    const { code, out } = await run(['ask', 'symbol', '--name', 'passedOn']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(`exported, without being published, at ${file}:1 by @acme/lib`);
    expect(out).not.toContain('went elsewhere');
  });

  it('answers a name nothing declares on stdout, with what it read and where else the name may be written', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    for (const verb of ['uses', 'symbol']) {
      const unwritten = await run(['ask', verb, '--name', 'neverWritten']);
      expect(unwritten.err).toBe('');
      expect(unwritten.code).toBe(EXIT_CLEAN);
      expect(unwritten.out).toContain('`neverWritten` is not published by this workspace, and no published name contains it');
      expect(unwritten.out).toContain('No file in this workspace declares `neverWritten`, at its top level or as a member.');
      expect(unwritten.out).toContain('A name written only as text, in a string or a comment, declares nothing: a text search such as `rg` finds it.');
      expect(unwritten.out).not.toContain('See the skill');
      // Dated with the generation it was read from, as every answer is, which
      // `variance index` made before the question, so the checkout was not compared with it.
      expect(unwritten.out).toMatch(/^Snapshot \S+ may miss later changes: run `variance index`\.$/mu);
      // `uses` asks nothing of the installed dependencies; `symbol` says what they publish.
      if (verb === 'uses') expect(unwritten.out).not.toContain('installed dependency');
      else expect(unwritten.out).toContain('installed dependency');
    }
  });

  it('answers `uses` for a name another package imports by a deep path, marking each import as deep', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    for (const [name, site] of [
      ['addTax', 'apps/app/src/total.ts:1'],
      ['formatPrice', 'apps/app/src/label.ts:1'],
      ['clamp', 'apps/app/src/bounded.ts:1'],
    ] as const) {
      const { code, out } = await run(['ask', 'uses', '--name', name]);
      expect(code).toBe(EXIT_CLEAN);
      expect(out).toMatch(new RegExp(`^${site} — @acme/app, deep import of @acme/lib`, 'm'));
    }
  });

  it('answers `symbol` for a name imported by a deep path: where it is declared, that it is not published, and who imports it', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'symbol', '--name', 'addTax']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain('declared at packages/lib/src/internal/math.ts:1');
    expect(out).toContain('not published: @acme/lib declares an entry, and this file is not behind it');
    expect(out).toMatch(/^ {2}apps\/app\/src\/total\.ts:1 — @acme\/app, deep import of @acme\/lib\/src\/internal\/math$/m);
  });

  it('marks a deep import that renames the name with the name its file binds', async () => {
    checkout({ 'apps/app/src/taxed.ts': "import { addTax as withTax } from '@acme/lib/src/internal/math';\nexport const taxed = withTax(1);\n" });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'symbol', '--name', 'addTax']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^ {2}apps\/app\/src\/taxed\.ts:1 — @acme\/app, deep import of @acme\/lib\/src\/internal\/math \(as withTax\)$/m);
    expect(out).toMatch(/^ {2}apps\/app\/src\/total\.ts:1 — @acme\/app, deep import of @acme\/lib\/src\/internal\/math$/m);
  });

  it('lists a package that declares no entry by what other packages import from it, public or private, and none of it as deep', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'packages']);

    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^2 packages that declare no entry are imported by path/m);
    expect(out).toMatch(/^ {2}@acme\/kit — 2 names from 2 of its files$/m);
    expect(out).toMatch(/^ {2}@acme\/kit-private — 1 name from 1 of its files$/m);
    expect(out).not.toMatch(/unusedRate|orphan|taxOf/);
    expect(out).toMatch(/3 imports reach past a published entrypoint/);
    expect(out).toMatch(/^ {2}variance ask entrypoint --package @acme\/kit$/m);
  });

  it('answers `entrypoint` for a package that declares no entry with what other packages import from it', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const kit = await run(['ask', 'entrypoint', '--package', '@acme/kit']);
    expect(kit.code).toBe(EXIT_CLEAN);
    expect(kit.out).toMatch(/^@acme\/kit declares no entry: .* Other packages import 2 names from 2 of its files by path, most imported first:$/m);
    expect(kit.out).toMatch(/^ {2}@acme\/kit\/src\/money\/tax — 1 name, imported by 1 file$/m);
    expect(kit.out).toMatch(/^ {2}@acme\/kit\/src\/ui\/Button — 1 name, imported by 1 file$/m);
    expect(kit.out).not.toMatch(/unusedRate|orphan|kit-private/);

    const button = await run(['ask', 'entrypoint', '--package', '@acme/kit/src/ui/Button']);
    expect(button.code).toBe(EXIT_CLEAN);
    expect(button.out).toMatch(/^ {2}Button — imported by 1 file$/m);
    expect(button.out).toMatch(/^ {2}variance ask uses --name Button --package @acme\/kit\/src\/ui\/Button$/m);

    const hidden = await run(['ask', 'entrypoint', '--package', '@acme/kit-private']);
    expect(hidden.code).toBe(EXIT_CLEAN);
    expect(hidden.out).toMatch(/^@acme\/kit-private declares no entry: .* Other packages import 1 name from 1 of its files by path, most imported first:$/m);
    expect(hidden.out).toMatch(/^ {2}@acme\/kit-private\/src\/stamp — 1 name, imported by 1 file$/m);
  });

  it('answers `uses` and `symbol` for a name imported from a package that declares no entry, without calling the import deep', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const uses = await run(['ask', 'uses', '--name', 'taxOf']);
    expect(uses.code).toBe(EXIT_CLEAN);
    expect(uses.out).toMatch(/^apps\/app\/src\/checkout\.ts:1 — @acme\/app, by path from @acme\/kit\/src\/money\/tax; used on line 3$/m);
    expect(uses.out).not.toContain('deep import');

    const symbol = await run(['ask', 'symbol', '--name', 'taxOf']);
    expect(symbol.code).toBe(EXIT_CLEAN);
    expect(symbol.out).toContain('declared at packages/kit/src/money/tax.ts:1');
    expect(symbol.out).toContain('not published: @acme/kit declares no entry');
  });

  it('keeps answering after an index that only an importer changed, which refreshes the reading in place', async () => {
    checkout();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    writeFileSync('apps/app/src/again.ts', "import { addTax } from '@acme/lib/src/internal/math';\nimport { stamp } from '@acme/kit-private/src/stamp';\n\nconsole.log(stamp(String(addTax(1))));\n");
    commit('an importer that exports nothing');
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const uses = await run(['ask', 'uses', '--name', 'addTax']);
    expect(uses.code).toBe(EXIT_CLEAN);
    expect(uses.out).toMatch(/^apps\/app\/src\/again\.ts:1 — @acme\/app, deep import of @acme\/lib\/src\/internal\/math; used on line 4$/m);
    expect(uses.out).toMatch(/^apps\/app\/src\/total\.ts:1 — @acme\/app, deep import/m);

    const packages = await run(['ask', 'packages']);
    expect(packages.out).toMatch(/4 imports reach past a published entrypoint/);
    const hidden = await run(['ask', 'entrypoint', '--package', '@acme/kit-private/src/stamp']);
    expect(hidden.out).toMatch(/^ {2}stamp — imported by 2 files$/m);
  });

  it('keeps the imports into a package whose declared entry leads to no file: of that entry, and past it', async () => {
    checkout(GONE);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const packages = await run(['ask', 'packages']);
    expect(packages.code).toBe(EXIT_CLEAN);
    // The import of `@acme/gone` itself names the entry, and only the one of `src/hush` reaches past it.
    expect(paragraph(packages.out, /past a published entrypoint/)).toMatch(/^4 imports reach past .*(\n.*)*\n {2}@acme\/gone — 1 import(\n|$)/);
    expect(paragraph(packages.out, /could not follow to a source file/)).toBe(
      '1 package declares an entry this reading could not follow to a source file, such as a build output the checkout ' +
        'does not hold, so none of its names are listed. 1 import names an entry like that, most first:\n  @acme/gone — 1 import',
    );
    expect(packages.out).toMatch(/^ {2}variance ask entrypoint --package @acme\/gone$/m);

    const gone = await run(['ask', 'entrypoint', '--package', '@acme/gone']);
    expect(gone.code).toBe(EXIT_CLEAN);
    expect(gone.out).toMatch(/^@acme\/gone declares an entry this reading could not follow to a source file, .* so none of its names are listed\.$/m);
    expect(paragraph(gone.out, /that this reading could not follow/)).toBe(
      '1 import names an entry @acme/gone declares that this reading could not follow, most imported first:\n' +
        '  @acme/gone — 1 name, imported by 1 file',
    );
    expect(gone.out).toMatch(/^ {2}@acme\/gone\/src\/hush — 1 name, imported by 1 file$/m);
    const hush = await run(['ask', 'entrypoint', '--package', '@acme/gone/src/hush']);
    expect(hush.out).toMatch(/^ {2}hush — imported by 1 file$/m);

    writeFileSync('apps/app/src/again.ts', "import { hush } from '@acme/gone/src/hush';\n\nconsole.log(hush('again'));\n");
    commit('a second importer');
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const uses = await run(['ask', 'uses', '--name', 'hush']);
    expect(uses.code).toBe(EXIT_CLEAN);
    expect(uses.out).toMatch(/^apps\/app\/src\/again\.ts:1 — @acme\/app, deep import of @acme\/gone\/src\/hush; used on line 3$/m);
    expect(uses.out).toMatch(/^apps\/app\/src\/hushed\.ts:1 — @acme\/app, deep import of @acme\/gone\/src\/hush; used on line 2$/m);
    expect(uses.out).toMatch(/^apps\/app\/src\/entered\.ts:1 — @acme\/app, through @acme\/gone, an entry this reading could not follow to a source file$/m);
  });

  it('reads an entry declared by `typings` alone as declared, in the count of packages and of their imports alike', async () => {
    checkout(TYPED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const packages = await run(['ask', 'packages']);
    expect(packages.code).toBe(EXIT_CLEAN);
    expect(paragraph(packages.out, /could not follow to a source file/)).toBe(
      '1 package declares an entry this reading could not follow to a source file, such as a build output the checkout ' +
        'does not hold, so none of its names are listed. 1 import names an entry like that, most first:\n  @acme/typed — 1 import',
    );
    expect(packages.out).not.toMatch(/^ {2}@acme\/typed — \d+ names? from/m);

    const typed = await run(['ask', 'entrypoint', '--package', '@acme/typed']);
    expect(typed.code).toBe(EXIT_CLEAN);
    expect(typed.out).toMatch(/^@acme\/typed declares an entry this reading could not follow to a source file, .* so none of its names are listed\.$/m);
  });

  it('names the import of a package that is not built and inherits its `outDir`, beside one that publishes a wildcard', async () => {
    checkout(INHERITED);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const plank = await run(['ask', 'symbol', '--name', 'plank']);
    expect(plank.code).toBe(EXIT_CLEAN);
    expect(plank.out).toMatch(/^import \{ plank \} from '@acme\/built';$/m);
    const nail = await run(['ask', 'symbol', '--name', 'nail']);
    expect(nail.out).toMatch(/^import \{ nail \} from '@acme\/built\/typed';$/m);
    const oak = await run(['ask', 'symbol', '--name', 'oak']);
    expect(oak.out).toMatch(/^import \{ oak \} from '@acme\/wild\/oak';$/m);
  });
});
