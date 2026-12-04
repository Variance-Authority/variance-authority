import { PassThrough } from 'node:stream';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readHelp } from './walk.js';
import { HELP, HELP_TOOLS, audience } from './tools.js';
import { serveWorkspace } from './server.js';
import { writePages } from './write.js';
import { FoundNothing } from './tools/find.js';
import { publishing } from './__fixtures__/published-then-written.js';
import { indexedCopy } from './__fixtures__/indexed-copy.js';

const WORKSPACE = join(dirname(fileURLToPath(import.meta.url)), './__fixtures__/workspace');
const READING = readHelp(WORKSPACE);
// `symbol` and `uses` read the source index of a checkout, which the fixture is published into.
const INDEXED = await indexedCopy(WORKSPACE);
afterAll(INDEXED.remove);

function call(name: string, args: Record<string, unknown> = {}): string {
  const tool = HELP_TOOLS.find((candidate) => candidate.name === name);
  if (tool === undefined) throw new Error(`no tool named \`${name}\``);
  return name === 'docs_symbol' || name === 'docs_uses' || name === 'docs_gaps' ? tool.run(INDEXED.help, args, { root: INDEXED.root }) : tool.run(READING, args);
}

describe('the question that takes no argument', () => {
  it('answers with the specifiers every other tool takes as an argument', () => {
    // The whole reason this tool takes no argument. A model that has to guess a package
    // name to ask anything will guess, and a wrong guess reads exactly like a
    // workspace that does not publish the thing.
    const text = call('docs_packages');
    expect(text).toContain('alpha —');
    expect(text).toContain('alpha/deep —');
    expect(text).toContain('beta —');
  });

  it('says how much of each door is used and documented', () => {
    expect(call('docs_packages')).toMatch(/alpha — \d+ names?, \d+ imported elsewhere, \d+ documented/);
  });

  it('reports a specifier that reaches past a published entrypoint', () => {
    const reaching = {
      ...READING,
      deep: [{ specifier: 'alpha/values', by: 'beta', at: 'packages/beta/src/index.ts', line: 2, names: [] }],
    };
    const tool = HELP_TOOLS.find((candidate) => candidate.name === 'docs_packages')!;
    expect(tool.run(reaching, {})).toMatch(/^ {2}alpha — 1 import$/m);
    expect(tool.run(reaching, {})).toMatch(/^ {2}variance ask entrypoint --package alpha$/m);
    const door = HELP_TOOLS.find((candidate) => candidate.name === 'docs_entrypoint')!;
    expect(door.run(reaching, { package: 'alpha' })).toContain('  alpha/values — 0 names, imported by 1 file');
    expect(door.run(reaching, { package: 'alpha/values' })).toMatch(/^ {2}the whole module, no name read — imported by 1 file$/m);
  });

  it('says when a file could not be read, because a missed import makes a live name look dead', () => {
    const partial = { ...READING, unreadable: ['packages/beta/src/broken.ts'] };
    const tool = HELP_TOOLS.find((candidate) => candidate.name === 'docs_packages')!;
    expect(tool.run(partial, {})).toContain('the usage counts above are floors');
  });
});

describe('what one door opens', () => {
  it('is ranked by how much of the repository reaches for each name', () => {
    const names = call('docs_entrypoint', { package: 'alpha' })
      .split('\n')
      .slice(2)
      .map((line) => line.split(' ')[0]);
    expect(names[0]).toBe('Reading');
  });

  it('carries the kind, the counts and the first line of the doc', () => {
    expect(call('docs_entrypoint', { package: 'alpha' })).toContain(
      'measure [function] 1 import by published path from 1 other package — Measures the thing, and says how much of it there was.',
    );
  });

  it('marks a name that says nothing about itself', () => {
    expect(call('docs_entrypoint', { package: 'alpha' })).toContain('Reading [class] 2 imports by published path from 1 other package — UNDOCUMENTED');
  });

  it('answers the main entrypoint when no subpath is named', () => {
    expect(call('docs_entrypoint', { package: 'alpha' }).startsWith('alpha — ')).toBe(true);
  });

  it('names what is there when a package is not', () => {
    expect(() => call('docs_entrypoint', { package: 'gamma' })).toThrow(/this workspace publishes: alpha, beta/);
  });

  it('says a workspace publishes nothing rather than listing nothing', () => {
    const empty = { ...READING, packages: [] };
    const door = HELP_TOOLS.find((candidate) => candidate.name === 'docs_entrypoint')!;
    expect(() => door.run(empty, { package: 'gamma' })).toThrow(/publishes no package/);
    expect(() => door.run(empty, { package: 'gamma' })).not.toThrow(/publishes: *$/);
    const listing = HELP_TOOLS.find((candidate) => candidate.name === 'docs_packages')!;
    expect(listing.run(empty, {})).toMatch(/^This workspace publishes no package/);
  });

  it('takes the specifier the first question printed, unsplit', () => {
    expect(call('docs_entrypoint', { package: 'alpha/deep' })).toBe(
      call('docs_entrypoint', { package: 'alpha', subpath: './deep' }),
    );
    expect(() => call('docs_entrypoint', { package: 'alpha/nope' })).toThrow(/it opens: \., \.\/deep/);
  });

  it('names the doors that are there when a subpath is not', () => {
    expect(() => call('docs_entrypoint', { package: 'alpha', subpath: './nope' })).toThrow(/it opens: \., \.\/deep/);
  });
});

describe('one name in full', () => {
  const text = call('docs_symbol', { name: 'measure' });

  it('gives the import line a caller would write', () => {
    expect(text).toContain("import { measure } from 'alpha';");
  });

  it('gives the place, the signature and the whole doc', () => {
    expect(text).toContain('declared at packages/alpha/src/values.ts:6');
    expect(text).toContain('function measure(width: number): number');
    expect(text).toContain('The second paragraph, which a list has no room for.');
  });

  it('says who reaches for it', () => {
    expect(text).toContain('used by 1 package: beta — 1 import');
  });

  it('says outright when a name is silent, rather than leaving a blank', () => {
    expect(call('docs_symbol', { name: 'Reading' })).toContain('Nothing is written above this declaration.');
  });

  it('names the one published name that differs only in case, rather than sending the caller to search for it', () => {
    expect(() => call('docs_symbol', { name: 'MEASURE' })).toThrow(/`measure` is\. Names are matched exactly/);
  });

  it('answers from a specifier as well as from a package name', () => {
    expect(call('docs_symbol', { name: 'behind', package: 'alpha/deep' })).toBe(
      call('docs_symbol', { name: 'behind', package: 'alpha' }),
    );
  });

  it('answers with the file and line when the name is exported and never published', () => {
    expect(call('docs_symbol', { name: 'deeper' })).toContain('exported, without being published, at packages/beta/src/inner/deeper.ts:3');
  });

  it('refuses a name question when the host named no checkout to read the source index of', () => {
    for (const tool of HELP_TOOLS.filter(({ name }) => name === 'docs_symbol' || name === 'docs_uses'))
      expect(() => tool.run(READING, { name: 'deeper' })).toThrow(`\`${tool.name}\` reads the source index of a checkout, and this host named none`);
  });

  it('names the package that exports a name when another package is asked about it', () => {
    expect(() => call('docs_symbol', { name: 'deeper', package: 'alpha' })).toThrow(
      /not published by `alpha`; it is exported, without being published, at packages\/beta\/src\/inner\/deeper\.ts:3/,
    );
  });

  it('answers an unknown name as found nothing, pointing at the question that finds one', () => {
    expect(() => call('docs_symbol', { name: 'nope' })).toThrow(FoundNothing);
    expect(() => call('docs_symbol', { name: 'nope' })).toThrow(/ask `docs_search`/);
  });

  it('answers the files of an unknown name as found nothing, as its answer is', () => {
    const symbol = HELP_TOOLS.find((tool) => tool.name === 'docs_symbol')!;
    expect(() => symbol.files!(INDEXED.help, { name: 'nope' }, { root: INDEXED.root })).toThrow(FoundNothing);
  });

  it('refuses an empty name rather than answering about the first thing it finds', () => {
    expect(() => call('docs_symbol', {})).toThrow(/`name` is required/);
  });
});

describe('what the workspace says when the declaration says nothing', () => {
  const text = call('docs_symbol', { name: 'Reading' });

  it('finds the README passage that names it, and says which file that was', () => {
    expect(text).toContain('packages/alpha/README.md:');
    expect(text).toContain('A `Reading` is one measurement, kept.');
  });

  it('still reports the declaration as silent, rather than passing prose off as a doc', () => {
    // The sentence is the contract `docs_gaps` counts on. A README paragraph is
    // written about a package and may not describe the signature above it.
    expect(text).toContain('Nothing is written above this declaration.');
    expect(call('docs_gaps')).toContain('Reading');
  });

  it('says only that a name is silent when no prose names it either', () => {
    expect(call('docs_symbol', { name: 'Span' })).not.toContain('README.md');
  });
});

describe('where the repository already writes a name', () => {
  it('names every place it is imported, with a line to open', () => {
    const text = call('docs_uses', { name: 'behind' });
    expect(text).toContain('`behind` [const] is imported in 4 places, all from other packages.');
    expect(text).toContain('packages/beta/src/index.ts:2 — beta');
  });

  it('separates the files written to show it in use from the ones that depend on it', () => {
    const text = call('docs_uses', { name: 'behind' });
    expect(text).toContain('Stories, from other packages:');
    expect(text).toContain('packages/beta/src/again.stories.jsx:1');
    expect(text).toContain('Tests, from other packages:');
    expect(text).toContain('packages/beta/src/again.test.js:1');
  });

  it('puts the sites that share most of their path with a named file first', () => {
    const text = call('docs_uses', { name: 'behind', from: 'packages/beta/src/inner/other.ts' });
    const inner = text.indexOf('packages/beta/src/inner/deeper.ts');
    const outer = text.indexOf('packages/beta/src/index.ts');
    expect(inner).toBeGreaterThan(-1);
    expect(outer).toBeGreaterThan(-1);
    expect(inner).toBeLessThan(outer);
  });

  it('orders by path when no file is named, and says so rather than implying a ranking', () => {
    expect(call('docs_uses', { name: 'behind' })).toContain('Path order; `from` sorts nearest first.');
    expect(call('docs_uses', { name: 'behind', from: 'packages/beta/src/inner/other.ts' })).toContain(
      'Nearest to packages/beta/src/inner/other.ts first.',
    );
  });

  it('answers plainly when nothing in the workspace imports a published name', () => {
    expect(call('docs_uses', { name: 'Span' })).toBe(
      '`Span` [type] is published and nothing in this workspace imports it; a namespace imported by name that goes somewhere whole and, outside Rust, a call through a qualified path are not counted. `docs_symbol` has its signature and what is written above it.',
    );
  });

  it('answers an unknown name as found nothing, pointing at the question that finds one', () => {
    expect(() => call('docs_uses', { name: 'nope' })).toThrow(FoundNothing);
    expect(() => call('docs_uses', { name: 'nope' })).toThrow(/ask `docs_search`/);
  });
});

describe('finding a name somebody can only describe', () => {
  it('matches the documentation, not only the name', () => {
    expect(call('docs_search', { query: 'how much of it' })).toContain('measure');
  });

  it('matches a name case-insensitively', () => {
    expect(call('docs_search', { query: 'READING' })).toContain('Reading');
  });

  it('carries the specifier each result is published from', () => {
    expect(call('docs_search', { query: 'behind' })).toContain('alpha/deep · behind');
  });

  it('says nothing matched, and what to do instead', () => {
    expect(call('docs_search', { query: 'zzz' })).toContain('`packages` lists every entrypoint');
  });

  it('finds a name the repository exports and no manifest publishes', () => {
    // `deeper` is exported from a file inside beta that beta's entrypoint never
    // re-exports, which is what most code in most repositories is. A search that
    // only read the published surface would answer that this workspace has no
    // such name, which is false about the checkout it just read.
    const text = call('docs_search', { query: 'deeper' });
    expect(text.startsWith('1 exported match for `deeper` (not published):\n')).toBe(true);
    expect(text).toContain('deeper — beta · packages/beta/src/inner/deeper.ts:3');
  });

  it('reports a published name as published, and not twice', () => {
    const text = call('docs_search', { query: 'behind' });
    expect(text).toContain('alpha/deep · behind');
    // `behind` is exported by the file that declares it as well as published by
    // the manifest, so a second section naming it would report one name as two
    // findings and send the reader to the weaker of them.
    expect(text).not.toContain('exported somewhere in the repository');
  });
});

describe('the gap', () => {
  it('is the names another package imports and which say nothing', () => {
    const text = call('docs_gaps');
    expect(text).toContain('Reading [class] packages/alpha/src/values.ts:10 — used by 1 package: beta');
  });

  it('leaves out a name nothing outside its package imports', () => {
    expect(call('docs_gaps')).not.toContain('widths');
  });

  it('says so plainly when there is no gap', async () => {
    const source = await mkdtemp(join(tmpdir(), 'help-no-gap-'));
    const files: Record<string, string> = {
      'package.json': JSON.stringify({ name: 'no-gap', private: true, workspaces: ['packages/*'] }),
      'packages/kit/package.json': JSON.stringify({ name: 'kit', type: 'module', exports: { '.': { types: './dist/index.d.ts', default: './dist/index.js' } } }),
      'packages/kit/tsconfig.json': JSON.stringify({ compilerOptions: { rootDir: './src', outDir: './dist' } }),
      'packages/kit/src/index.ts': '/** Twice `value`. */\nexport function twice(value: number): number { return value * 2; }\n',
      'packages/app/package.json': JSON.stringify({ name: 'app', type: 'module', dependencies: { kit: '*' } }),
      'packages/app/src/main.ts': "import { twice } from 'kit';\n\nexport const four = twice(2);\n",
    };
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(source, path)), { recursive: true });
      await writeFile(join(source, path), text);
    }
    const documented = await indexedCopy(source);
    try {
      const tool = HELP_TOOLS.find((candidate) => candidate.name === 'docs_gaps')!;
      expect(tool.run(documented.help, {}, { root: documented.root })).toContain('carries documentation');
    } finally {
      await documented.remove();
      await rm(source, { recursive: true, force: true });
    }
  });

  it('reads the published store, and refuses a value no store holds', () => {
    // One answer to the question, the one `variance ask gaps` gives: the addon reads the rows and any layer over them.
    const tool = HELP_TOOLS.find((candidate) => candidate.name === 'docs_gaps')!;
    expect(() => tool.run({ ...READING }, {})).toThrow(/reads a published workspace snapshot, and this host holds none/);
  });
});

describe('who imports a name', () => {
  const entry = {
    name: 'Viewport',
    kind: 'interface',
    at: 'packages/core/src/format/environment.ts',
    line: 73,
    usedBy: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    uses: 21,
  };

  it('leads with the count, because that is what a reader ranks on', () => {
    expect(audience(entry, 12)).toBe('7 packages: a, b, c, d, e, f, g');
  });

  it('says outright when it stopped naming them', () => {
    // A capped list that does not say so reads as a complete one, and the
    // reader's next move depends on knowing which of the two they got.
    expect(audience(entry, 3)).toBe('7 packages: a, b, c, and 4 more');
  });
});

describe('the server', () => {
  it('announces the five tools over the protocol it shares with the report server', async () => {
    const input = new PassThrough();
    const output = new PassThrough();

    const stop = serveWorkspace(WORKSPACE, { input, output });
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`);

    const line = await new Promise<string>((resolve) => output.once('data', resolve));
    stop();

    const listed = JSON.parse(String(line)).result.tools as { name: string }[];
    expect(listed.map((tool) => tool.name)).toEqual(HELP_TOOLS.map((tool) => tool.name));
  });

  it('calls itself something other than the report server, so a client can tell them apart', async () => {
    const input = new PassThrough();
    const output = new PassThrough();

    const stop = serveWorkspace(WORKSPACE, { input, output });
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' })}\n`);

    const line = await new Promise<string>((resolve) => output.once('data', resolve));
    stop();

    expect(JSON.parse(String(line)).result.serverInfo.name).toBe(HELP.name);
  });

  it('answers a tool call from the workspace on disk', async () => {
    const input = new PassThrough();
    const output = new PassThrough();

    const stop = serveWorkspace(WORKSPACE, { input, output });
    input.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'docs_symbol', arguments: { name: 'measure' } },
      })}\n`,
    );

    const line = await new Promise<string>((resolve) => output.once('data', resolve));
    stop();

    expect(JSON.parse(String(line)).result.content[0].text).toContain("import { measure } from 'alpha';");
  });

  it('reads the source tree for a question that names a path', async () => {
    // The tools are pure and cannot walk a repository, so a start point is only
    // answerable if the host handed one down. Asserted through the transport
    // because that is the only place the wiring exists: the reading and the
    // tree are settled by two different suppliers on the way to one call.
    const input = new PassThrough();
    const output = new PassThrough();

    const stop = serveWorkspace(WORKSPACE, { input, output });
    input.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'docs_search', arguments: { query: 'e', from: 'packages/beta/src/again.ts' } },
      })}\n`,
    );

    const line = await new Promise<string>((resolve) => output.once('data', resolve));
    stop();

    const text = JSON.parse(String(line)).result.content[0].text as string;
    expect(text).toContain('reachable from `packages/beta/src/again.ts`');
    expect(text).not.toContain('no source tree was read');
  });

  it('refuses a path the checkout does not hold, rather than answering unscoped', async () => {
    const input = new PassThrough();
    const output = new PassThrough();

    const stop = serveWorkspace(WORKSPACE, { input, output });
    input.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: { name: 'docs_search', arguments: { query: 'measure', from: 'packages/gamma/' } },
      })}\n`,
    );

    const line = await new Promise<string>((resolve) => output.once('data', resolve));
    stop();

    expect(JSON.parse(String(line)).result.content[0].text).toContain('not found');
  });
});

describe('a server over a generation it reuses', () => {
  const fixture = publishing();
  beforeEach(fixture.before);
  afterEach(fixture.after);

  /** One line asked of a server over `root`, and the text it answered. */
  async function asked(root: string, name: string, args: Readonly<Record<string, unknown>>): Promise<string> {
    const input = new PassThrough();
    const output = new PassThrough();
    const stop = serveWorkspace(root, { input, output });
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })}\n`);
    const line = await new Promise<string>((resolve) => output.once('data', resolve));
    stop();
    return JSON.parse(String(line)).result.content[0].text as string;
  }

  const rename = async (root: string): Promise<void> => {
    const tax = join(root, 'packages/kit/src/tax.ts');
    await writeFile(tax, (await readFile(tax, 'utf8')).replace('taxOf', 'dutyOf'));
  };

  it('reads the checkout again before `docs_search` lists a name renamed since it', async () => {
    const root = await fixture.published();
    const before = await asked(root, 'docs_search', { query: 'taxOf' });
    expect(before).toContain('packages/kit/src/tax.ts');
    await rename(root);

    const after = await asked(root, 'docs_search', { query: 'taxOf' });
    expect(after).not.toContain('packages/kit/src/tax.ts');
    expect(after).not.toBe(before);
  });

  it('lists a row found by its doc under the name the checkout gives it now, dated after the rename', async () => {
    const root = await fixture.published({ 'packages/kit/src/tax.ts': '/** The levy on an amount. */\nexport function taxOf(amount: number): number {\n  return amount / 5;\n}\n' });
    expect(await asked(root, 'docs_search', { query: 'levy' })).toMatch(/^taxOf .*packages\/kit\/src\/tax\.ts/mu);
    const renamedAt = Date.now();
    await rename(root);

    const after = await asked(root, 'docs_search', { query: 'levy' });
    expect(after).toMatch(/^dutyOf .*packages\/kit\/src\/tax\.ts/mu);
    expect(after).not.toContain('taxOf');
    expect(Date.parse(/Snapshot (\S+)\.$/u.exec(after.trimEnd())?.[1] ?? '')).toBeGreaterThanOrEqual(renamedAt);
  });

  it('reads the checkout again before `docs_symbol` answers a name renamed since it', async () => {
    const root = await fixture.published();
    await rename(root);

    const answer = await asked(root, 'docs_symbol', { name: 'taxOf' });
    expect(answer).toContain('`taxOf` is not');
    expect(answer).not.toContain('tax.ts:1');
  });

  it('answers from it when only a file the answer does not name changed', async () => {
    const root = await fixture.published();
    const first = await asked(root, 'docs_search', { query: 'taxOf' });
    expect(await asked(root, 'docs_search', { query: 'taxOf' })).toBe(first);
  });

  it('reads the checkout again before `docs_uses` answers a name renamed since it', async () => {
    const root = await fixture.published();
    const first = await asked(root, 'docs_uses', { name: 'taxOf' });
    await rename(root);
    const again = await asked(root, 'docs_uses', { name: 'taxOf' });
    expect(again).not.toBe(first);
    expect(again).toContain('`taxOf` is not');
  });
});

describe('the same answers as files', () => {
  it('writes four, and names the workspace from its own manifest', async () => {
    const out = await mkdtemp(join(tmpdir(), 'help-pages-'));
    try {
      const written = writePages(WORKSPACE, out);
      expect(written.map((file) => file.at.slice(out.length + 1))).toEqual([
        'llms.txt',
        'help-index.md',
        'help-gaps.md',
        'help.json',
      ]);

      const llms = await readFile(join(out, 'llms.txt'), 'utf8');
      expect(llms.startsWith('# fixture-help\n\n> Two packages, one of which uses the other.\n')).toBe(true);

      // The reading itself, because every page above it is a rendering decision
      // somebody will disagree with, and disagreeing should cost a JSON.parse.
      const reading = JSON.parse(await readFile(join(out, 'help.json'), 'utf8'));
      expect(reading.packages.map((held: { name: string }) => held.name)).toEqual(['alpha', 'beta']);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  });
});

it.todo(
  'a workspace that publishes nothing says which file listed its members and how many manifests it read — needs the reading to carry the member list into `Help` and the published snapshot',
);
