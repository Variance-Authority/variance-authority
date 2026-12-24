/**
 * `vite build` with no source map, its default. Vite's own `vite:define`
 * reprints a module that reads `import.meta.env` and hands its map on only
 * where the build writes maps, so the probes turn maps on for the transforms
 * and take back the `.map` files that wrote.
 */

import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { build, type BuildOptions, type Plugin } from 'vite';
import { afterEach, describe, expect, it } from 'vitest';
import { deriveModules } from './captured-modules.js';
import { EXECUTION_GLOBAL } from './execution-global.js';
import { readTestCoverage } from './coverage-snapshot.js';
import { selectTestFiles } from './file-readers.js';
import { recordExecution } from './journal.js';
import { type ExecutionJournal, testSelectionProbes } from './probes.js';

// Comments ahead of the code, which `vite:define` drops, so every line under them moves.
const FLAG = [
  '// a comment',
  '/* a block',
  '   comment */',
  'export function flag(on) {',
  '  // inside',
  '  if (on) {',
  "    return import.meta.env.MODE + ' on';",
  '  }',
  "  return 'off';",
  '}',
  '',
].join('\n');

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

const CALLS = "import { flag } from './flag.js';\nconsole.log(flag(true));\n";

async function built(sourcemap: BuildOptions['sourcemap'], ahead: Plugin[] = [], main = CALLS) {
  const root = await realpath(await mkdtemp(resolve(tmpdir(), 'variance-build-maps-')));
  temporary.push(root);
  await mkdir(resolve(root, 'src'), { recursive: true });
  await writeFile(resolve(root, 'src/flag.js'), FLAG);
  await writeFile(resolve(root, 'src/main.js'), main);
  await writeFile(resolve(root, 'src/react.js'), 'export const registerClientReference = (...of) => of;\nexport const createServerReference = (id) => id;\n');
  const output = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [...ahead, testSelectionProbes({ root })],
    build: { write: false, minify: false, sourcemap, rollupOptions: { input: resolve(root, 'src/main.js') } },
  });
  const [bundle] = Array.isArray(output) ? output : [output];
  const files = 'output' in bundle! ? bundle.output : [];
  return { root, files, code: files.find((file) => file.type === 'chunk')?.code ?? '' };
}

/** Which regions of `src/flag.js` the built page entered, its bundles loaded in order. */
async function ran(root: string, code: string, ...more: string[]) {
  const page = createContext({ console: { log: () => undefined } });
  for (const bundle of [code, ...more]) runInContext(`(() => {${bundle}\n})()`, page);
  const journal = JSON.parse(runInContext(`JSON.stringify(globalThis[${JSON.stringify(EXECUTION_GLOBAL)}].drain())`, page)) as ExecutionJournal;
  const id = /\.[rm]\("(src\/flag\.js@[0-9a-f]{32})"/.exec(code)?.[1];
  const { blocks } = (await deriveModules(root, [id!], undefined)).get(id!)!;
  const hits = journal.modules.find((module) => module.id === id)!.hits;
  return blocks.map((block, ordinal) => [`${block.name}/${block.path}`, hits.includes(ordinal)]);
}

describe('`vite build` that writes no source map', () => {
  it('places the probes through the map `vite:define` writes once maps are on, so the branch it ran is entered', async () => {
    const { root, code } = await built(false);

    expect(await ran(root, code)).toEqual([
      ['/module', true],
      ['flag/entry', true],
      ['flag/if#0/then', true],
      ['flag/if#0/else', false],
      ['flag/if#0/after', false],
    ]);
  });

  it('writes no `.map` file and names none, as the build would without the probes', async () => {
    const { files, code } = await built(false);

    expect(files.map((file) => file.fileName).filter((name) => name.endsWith('.map'))).toEqual([]);
    expect(code).not.toMatch(/sourceMappingURL/);
  });

  it('keeps a `.map` file another plugin emits, taking out only the maps of what the build wrote', async () => {
    const emits: Plugin = {
      name: 'emits-a-map',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'other.map', source: '{}' });
      },
    };
    const { files } = await built(false, [emits]);

    expect(files.map((file) => file.fileName).filter((name) => name.endsWith('.map'))).toEqual(['other.map']);
  });

  it('keeps the maps a build writes itself', async () => {
    const { files, code } = await built(true);

    expect(files.map((file) => file.fileName).filter((name) => name.endsWith('.map'))).toHaveLength(1);
    expect(code).toMatch(/sourceMappingURL/);
  });
});

/** Writes `text` in place of `src/flag.js`, with the empty map `@vitejs/plugin-rsc` returns where it replaces a module. */
function replaces(text: string): Plugin {
  return {
    name: 'replaces-the-module',
    transform: (_code, id) => (id.endsWith('/flag.js') ? { code: text, map: { mappings: '' } } : undefined),
  };
}

// The stub a server build holds for an export of a `"use client"` module.
const REFERENCED = [
  'import * as $$ReactServer from "./react.js";',
  '// the file\'s own comment — kept',
  'export const flag = /* #__PURE__ */ $$ReactServer.registerClientReference(  () => { throw new Error("\'" + "flag" + "\' is called on server") },  "9a16",  "flag");',
  '',
].join('\n');
const LOADS = "import { flag } from './flag.js';\nconsole.log(flag);\n";
const MODULE_ALONE = [
  ['/module', true],
  ['flag/entry', false],
  ['flag/if#0/then', false],
  ['flag/if#0/else', false],
  ['flag/if#0/after', false],
];

describe('a step that writes a module holding none of the file, and returns an empty map', () => {
  it('is marked as loaded where it left only the imports, as the scan ahead of a React Server Components build does', async () => {
    const { code } = await built(false, [replaces('import "./main.js";\n')], "import './flag.js';\n");

    expect(code).toMatch(/\.m\("src\/flag\.js@~[0-9a-f]{32}"\)/);
  });

  it.each([
    ['as React writes it', `"'" + "flag" + "'`],
    ['with the parts of its message grouped', `("'" + "flag") + "'`],
    ['with a comment in its message', `"'" + /* the export */ "flag" + "'`],
  ])('enters the module region alone where it left a reference to a client module, %s', async (_what, message) => {
    const { root, code } = await built(false, [replaces(REFERENCED.replace(`"'" + "flag" + "'`, message))], LOADS);

    expect(await ran(root, code)).toEqual(MODULE_ALONE);
  });

  it.each([
    ['a reference to a server action', 'import * as $$ReactClient from "./react.js";\nexport const flag = $$ReactClient.createServerReference("9a16#flag");\n'],
    ['text that only names the call', 'export const flag = "registerClientReference(x)";\n'],
  ])('is marked as loaded where it left %s', async (_what, text) => {
    const { code } = await built(false, [replaces(text)], LOADS);

    expect(code).toMatch(/\.m\("src\/flag\.js@~[0-9a-f]{32}"\)/);
  });

  it('keeps what the module itself entered when the reference loads beside it', async () => {
    const own = await built(false);
    const reference = await built(false, [replaces(REFERENCED)], LOADS);
    const entered = await ran(own.root, own.code);

    expect(await ran(own.root, own.code, reference.code)).toEqual(entered);
    expect(await ran(own.root, reference.code, own.code)).toEqual(entered);
  });

  it.each([
    ['returns first', '{ throw', '{ if (on) return 1; throw'],
    ['takes an argument', '() => {', '(on) => {'],
    ['is no arrow function', '() => {', 'function () {'],
    ['waits for code of its own', '() => { throw', 'async () => { await on(); throw'],
    ['calls code of its own for what it throws', 'throw new', 'throw refusal() || new'],
    ['computes a part of the message', 'Error(', 'Error(+'],
    ['calls code of its own for a part of the message', '+ "flag" +', '+ named("flag") +'],
  ])('is refused where a function it wrote %s', async (_what, plain, written) => {
    const kept = REFERENCED.replace(plain, written);

    await expect(built(false, [replaces(kept)], LOADS)).rejects.toThrow(/`src\/flag\.js`: the transforms ahead of the probes rewrote the file and handed on a map with no mappings/);
  });
});

describe('a page that imports a file for its text, with `?raw`', () => {
  const TEXT = "import text from './flag.js?raw';\nglobalThis.text = text;\n";
  const story = 'story:flag--shown';

  /** The page run once and recorded as one story. */
  async function recorded(main: string) {
    const { root, code } = await built(false, [], main);
    const page = createContext({ console: { log: () => undefined } });
    runInContext(`(() => {${code}\n})()`, page);
    const drained = JSON.parse(runInContext(`JSON.stringify(globalThis[${JSON.stringify(EXECUTION_GLOBAL)}].drain())`, page)) as ExecutionJournal;
    const coverageFile = resolve(root, 'coverage.bin');
    await recordExecution({ root, cacheRoot: root, coverageFile, subjects: [{ owner: story, journal: drained }] });
    const { modules, tests } = await readTestCoverage(coverageFile);
    const selects = (line: number) =>
      selectTestFiles(coverageFile, `diff --git a/src/flag.js b/src/flag.js\n--- a/src/flag.js\n+++ b/src/flag.js\n@@ -${line} +${line} @@\n-old\n+new\n`);
    return {
      code,
      text: runInContext('globalThis.text', page) as string,
      rows: modules.filter(({ file }) => file === 'src/flag.js'),
      held: tests[0]!.preconditions.map(({ name }) => name),
      selects,
    };
  }

  it('is one row by function where the page also runs the file, and an edit no function saw run still selects the page', async () => {
    const { code, text, rows, held, selects } = await recorded(TEXT + CALLS);

    expect(text).toBe(FLAG);
    expect(code).not.toContain('src/flag.js@~');
    expect(rows.map(({ instrumented, blocks }) => [instrumented, blocks.filter(({ testFiles }) => testFiles.length > 0).map(({ path }) => path)]))
      .toEqual([[true, ['module', 'entry', 'if#0/then']]]);
    expect(held).toContain('src/flag.js');
    // Line 9 is the return the page never reached; the text it shows holds that line too.
    expect(await selects(9)).toEqual([story]);
  });

  it('holds the file as what the page depends on, and no row of code, where the page only shows it', async () => {
    const { rows, held, selects } = await recorded(TEXT);

    expect(rows).toEqual([]);
    expect(held).toContain('src/flag.js');
    expect(await selects(9)).toEqual([story]);
  });

  it('is marked as loaded where the import asked for an address of the file rather than its text', async () => {
    const { code } = await built(false, [], TEXT.replace('?raw', '?url'));

    expect(code).toMatch(/\.m\("src\/flag\.js@~[0-9a-f]{32}"\)/);
  });
});
