import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { treeOf, type FileRecord } from '@variance-authority/mcp/tools';
import { readHelp } from './walk.js';
import { spellingOf, verbOf } from '@variance-authority/mcp/tools';
import { ask, inputFrom, invocationOf, toolNamed, verbs } from './ask.js';
import { HELP_TOOLS } from './tools.js';
import { indexedCopy } from './__fixtures__/indexed-copy.js';

const WORKSPACE = join(dirname(fileURLToPath(import.meta.url)), './__fixtures__/workspace');
const READING = readHelp(WORKSPACE);

describe('a verb is a tool, not a second implementation of one', () => {
  it('names every tool the server lists, with the wire prefix dropped', () => {
    expect(verbs().map(([verb]) => verb)).toEqual(['packages', 'classify', 'entrypoint', 'symbol', 'uses', 'search', 'grep', 'discover', 'intersection', 'orient', 'slowest-tests', 'retried-tests', 'not-run', 'journey-map', 'test-composition', 'test-claims', 'containment', 'concurrent', 'landed', 'stack', 'barrels', 'gaps']);
  });

  it('dispatches to the same value the server would have called', () => {
    for (const tool of HELP_TOOLS) expect(toolNamed(verbOf(tool))).toBe(tool);
  });

  it('answers a verb with exactly what the tool answers when asked from this binary', () => {
    // The questions an answer names are spelled as asked, so the tool is run as the verb runs it.
    const tool = toolNamed('search');
    expect(ask(READING, 'search', ['deep'])).toBe(tool.run(READING, { query: 'deep' }, invocationOf({})));
  });

  it('spells the inputs and the questions an answer names as this binary takes them', async () => {
    const indexed = await indexedCopy(WORKSPACE);
    try {
      const text = ask(indexed.help, 'uses', ['behind'], undefined, indexed.root);
      expect(text).toContain('Path order; `--from` sorts nearest first.');
      expect(() => ask(indexed.help, 'uses', ['nope'], undefined, indexed.root)).toThrow(/ask `variance-authority-help search` with it as the `--query`|ask `variance-authority-help search` with a word/);
    } finally {
      await indexed.remove();
    }
  });

  it('names what it answers when a verb is not one of them', () => {
    // A model handed "unknown verb" has one move left, which is to guess again.
    expect(() => toolNamed('symbols')).toThrow(/packages, classify, entrypoint, symbol, uses, search, grep, discover, intersection, orient, slowest-tests, retried-tests, not-run, journey-map, test-composition, test-claims, containment, concurrent, landed, stack, barrels, gaps/);
  });
});

describe('arguments, read off the schema the tool already publishes', () => {
  it('fills the first property from a bare word, so the common question is the short one', () => {
    expect(inputFrom(toolNamed('search'), ['viewport'])).toEqual({ query: 'viewport' });
  });

  it('takes the properties by name, in any order', () => {
    expect(inputFrom(toolNamed('uses'), ['--from', 'a/b.ts', '--name', 'deep'])).toEqual({
      name: 'deep',
      from: 'a/b.ts',
    });
  });

  it('fills bare words in schema order', () => {
    expect(inputFrom(toolNamed('entrypoint'), ['alpha', './deep'])).toEqual({
      package: 'alpha',
      subpath: './deep',
    });
  });

  it('refuses a misspelled flag rather than ignoring it', () => {
    // Every property of `uses` but one is optional, so an ignored typo would
    // answer with a plausible ranking by nothing and read like a repository
    // where nothing is written near you.
    expect(() => inputFrom(toolNamed('uses'), ['deep', '--form', 'a/b.ts'])).toThrow(
      /takes no `--form`; it takes: name, package, from/,
    );
  });

  it('refuses a flag given no value', () => {
    expect(() => inputFrom(toolNamed('uses'), ['--from'])).toThrow(/given no value/);
  });

  it('takes a boolean property as a switch without consuming the next argument', () => {
    expect(inputFrom(toolNamed('orient'), ['--declarations', '--files', 'src/page.ts'])).toEqual({ declarations: true, files: 'src/page.ts' });
    const spell = spellingOf({ shell: 'variance-authority-help' });
    expect(spell.question(toolNamed('orient'), { files: ['src/page.ts'], declarations: true })).toBe('`variance-authority-help orient --files src/page.ts --declarations`');
    expect(spell.question(toolNamed('orient'), { files: ['src/page.ts'], declarations: false })).toBe('`variance-authority-help orient --files src/page.ts`');
  });

  it('refuses an argument to a verb that takes none', () => {
    expect(() => inputFrom(toolNamed('gaps'), ['alpha'])).toThrow(/takes no argument `alpha`/);
  });

  it('reads each bare word of `intersection` as a question, typed as it would be asked alone', () => {
    expect(inputFrom(toolNamed('intersection'), ["symbol --name 'deep'", 'discover --from a/b.ts'])).toEqual({
      questions: [
        { question: 'symbol', input: { name: 'deep' } },
        { question: 'discover', input: { from: 'a/b.ts' } },
      ],
    });
  });

  it('reads an unquoted operator inside a question as part of its word', () => {
    expect(inputFrom(toolNamed('intersection'), ['discover --path ^src/(a|b)', 'discover --from a/b.ts'])).toEqual({
      questions: [
        { question: 'discover', input: { path: '^src/(a|b)' } },
        { question: 'discover', input: { from: 'a/b.ts' } },
      ],
    });
  });

  it('refuses a flag a question inside `intersection` does not take, naming that question', () => {
    expect(() => inputFrom(toolNamed('intersection'), ['symbol --form deep', 'discover --from a/b.ts'])).toThrow(
      /question 1, `symbol --form deep`: `symbol` takes no `--form`/,
    );
  });
});

describe('a verb that names a path', () => {
  const SOURCE: readonly FileRecord[] = [
    { file: 'packages/alpha/src/values.ts' },
    { file: 'packages/alpha/src/deep.ts' },
    {
      file: 'packages/alpha/src/index.ts',
      edges: [{ to: 'packages/alpha/src/values.ts', kind: 'imports' }],
    },
    {
      file: 'packages/beta/src/again.ts',
      edges: [{ to: 'packages/alpha/src/index.ts', kind: 'imports' }],
    },
  ];

  const walk = () => treeOf(SOURCE, WORKSPACE);

  it('is handed the source tree, so `--from` means the same from a shell as over the wire', () => {
    const text = ask(READING, 'search', ['e', '--from', 'packages/beta/src/again.ts'], walk);
    expect(text).toContain('reachable from `packages/beta/src/again.ts`');
    expect(text).toContain('Reading');
    expect(text).not.toContain('alpha · measure');
    expect(text).not.toContain('behind');
  });

  it('asks for no tree when the verb named no path', () => {
    let asked = 0;
    ask(READING, 'search', ['measure'], () => {
      asked += 1;
      return treeOf(SOURCE, WORKSPACE);
    });
    // Folding a graph for a question that named no path would charge every verb
    // for the one feature it did not use.
    expect(asked).toBe(0);
  });

  it('refuses the path rather than answering unscoped, when there is no tree to read', () => {
    const text = ask(READING, 'search', ['measure', '--from', 'packages/beta/src/again.ts']);
    expect(text).toContain('no source tree was read');
  });
});
