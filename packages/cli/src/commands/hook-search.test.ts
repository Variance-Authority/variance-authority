import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { symbol } from '@variance-authority/help/tools';
import { checkout, run } from './ask-packages.fixture.js';
import { runHook } from './hook.js';
import { searchedBy } from './hook-search.js';

/**
 * What the hook adds to a search: for each declared name the pattern looks for,
 * where it is declared and how many places import it, beside the lines the
 * search printed and never in place of them.
 */

const start = process.cwd();
let cache: string;
let root: string;
let said: string[];

beforeEach(async () => {
  cache = mkdtempSync(join(tmpdir(), 'va-hook-search-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
  root = checkout();
  said = [];
});

afterEach(() => {
  process.chdir(start);
  vi.unstubAllEnvs();
  rmSync(cache, { recursive: true, force: true });
  rmSync(root, { recursive: true, force: true });
});

const published = async (): Promise<void> => expect((await run(['index'])).code).toBe(0);

async function hook(tool: string, input: object, over: object = {}): Promise<Record<string, unknown> | undefined> {
  const out: string[] = [];
  const payload = { hook_event_name: 'PostToolUse', session_id: 's1', cwd: root, tool_name: tool, tool_input: input, tool_response: { stdout: 'a line\n', stderr: '', interrupted: false }, ...over };
  expect(await runHook({ out: (text) => out.push(text), err: (text) => said.push(text) }, JSON.stringify(payload))).toBe(0);
  return out.join('') === '' ? undefined : (JSON.parse(out.join('')) as { hookSpecificOutput: Record<string, unknown> }).hookSpecificOutput;
}

const bash = async (command: string, over: object = {}): Promise<string | undefined> => (await hook('Bash', { command }, over))?.['additionalContext'] as string | undefined;

const logged = (): readonly Record<string, unknown>[] => {
  const file = readdirSync(cache, { recursive: true, encoding: 'utf8' }).find((name) => name.endsWith('s1.jsonl'));
  return file === undefined ? [] : readFileSync(join(cache, file), 'utf8').trim().split('\n').map((row) => JSON.parse(row) as Record<string, unknown>);
};

describe('a search for a declared name', () => {
  it('keeps the lines printed, and adds the declaration, the importers and the commands that say more', async () => {
    await published();
    const answer = await hook('Bash', { command: 'rg -n addTax packages' });
    expect(answer).not.toHaveProperty('updatedToolOutput');
    const note = answer?.['additionalContext'] as string;
    expect(note).toContain('`addTax` [function] is imported in');
    expect(note).toContain('packages/lib/src/internal/math.ts:');
    expect(note).toContain('variance ask uses --name addTax');
    expect(note).toMatch(/\nSnapshot \S+ may miss later changes: run `variance index`\./);
    expect(note.length).toBeLessThan(700);
    expect(logged()).toMatchObject([{ did: 'note', names: ['addTax'] }]);
  });

  it('opens on where the name is declared, then says what `ask uses` does, word for word', async () => {
    await published();
    const [headline] = (await run(['ask', 'uses', '--name', 'greet'])).out.split('\n').filter((line) => line.startsWith('`greet`'));
    expect((await bash('grep -rn "greet(" apps'))?.split('\n')[0]).toBe(`packages/lib/src/greet.ts:1: ${headline}`);
  });

  it('names the ones past the third, which it does not look up', async () => {
    await published();
    expect(await bash("rg 'addTax|greet|clamp|taxOf|stamp'")).toContain('Not looked up: `taxOf`, `stamp`.');
    expect(await bash("rg 'addTax|greet|clamp|formatPrice'", { agent_id: 'a2' })).toContain('Not looked up: `formatPrice`.');
    expect(await bash('rg slug', { agent_id: 'a3' })).toBeUndefined();
  });

  it('gives the commands for any of the names when it is about several', async () => {
    await published();
    expect(await bash("rg 'addTax|greet'")).toContain('`variance ask uses --name <name>` lists the importers');
  });

  it('prints a command the shell passes on as written, whatever the name holds', async () => {
    root = checkout({ 'apps/app/src/store.ts': 'export const $store = 1;\n', 'apps/app/src/reads-store.ts': "import { $store } from './store.js';\nvoid $store;\n" });
    await published();
    expect(await bash("rg -F '$store'")).toContain("`variance ask uses --name '$store'` lists the importers");
  });

  it('is given when any search of the line for the name covers it', async () => {
    await published();
    expect(await bash('rg addTax packages/kit; rg addTax packages/lib')).toContain('`addTax`');
  });

  it('says what its paths start at when the agent stands elsewhere in the checkout', async () => {
    await published();
    expect(await bash('rg addTax', { cwd: join(root, 'packages/lib') })).toContain(`Its paths start at ${root}.`);
    expect(await bash('rg greet')).not.toContain('Its paths start at');
  });

  it('is read from the host\'s own search tool too', async () => {
    await published();
    expect((await hook('Grep', { pattern: '\\baddTax\\b', path: 'packages' }))?.['additionalContext']).toContain('`addTax`');
  });

  it('notes a name once to an agent, and again to another', async () => {
    await published();
    expect(await bash('rg addTax')).toBeDefined();
    expect(await bash('rg addTax')).toBeUndefined();
    expect(await bash('rg addTax', { agent_id: 'a2' })).toBeDefined();
    expect(logged().map(({ did, why }) => why ?? did)).toEqual(['note', 'noted before', 'note']);
  });
});

describe('a search the note has nothing for', () => {
  it('gets none when no file declares the name', async () => {
    await published();
    expect(await bash('rg nowhereAtAll')).toBeUndefined();
    expect(logged()).toMatchObject([{ did: 'left', why: 'not one declaration' }]);
  });

  it('gets none when several files declare it, since the search may mean any of them', async () => {
    root = checkout({ 'apps/app/src/one.ts': 'const twice = 1;\nvoid twice;\n', 'apps/app/src/two.ts': 'const twice = 2;\nvoid twice;\n' });
    await published();
    expect(await bash('rg twice')).toBeUndefined();
  });

  it('gets none when no other file uses the name, since the lines printed already show all of it', async () => {
    root = checkout({ 'apps/app/src/alone.ts': 'export const lone = 1;\nvoid lone;\n' });
    await published();
    expect(await bash('rg lone')).toBeUndefined();
    expect(logged()).toMatchObject([{ why: 'used in one file' }]);
  });

  it('gets none for a name no file exports, a member or one its file keeps, since nothing imports it', async () => {
    root = checkout({
      'apps/app/src/shape.ts': 'export interface Shape {\n  readonly corners: number;\n}\nfunction kept(): number {\n  return 1;\n}\nvoid kept();\n',
      'apps/app/src/reads.ts': "import type { Shape } from './shape.js';\nexport const count = (shape: Shape): number => shape.corners;\n",
    });
    await published();
    expect(await bash('rg corners')).toBeUndefined();
    expect(await bash('rg kept')).toBeUndefined();
    expect(logged().map(({ why }) => why)).toEqual(['not exported', 'not exported']);
  });

  it('gets none when no file searched declares or imports the name, since the word there is another', async () => {
    await published();
    expect(await bash('rg addTax packages/kit')).toBeUndefined();
    expect(logged()).toMatchObject([{ why: 'not of a file searched' }]);
    expect(await bash('rg addTax packages/kit apps/app/src/total.ts')).toContain('`addTax`');
  });

  it('gets none when the host may have reported the directory before a `cd` or after it, and only one of them holds the name', async () => {
    await published();
    expect(await bash('cd packages/kit && rg addTax')).toBeUndefined();
    expect(await bash('cd .. && rg addTax', { cwd: join(root, 'packages/kit') })).toBeUndefined();
    expect(await bash('cd .. && rg addTax')).toBeUndefined();
    expect(logged().map(({ why }) => why)).toEqual(['either of two folders', 'either of two folders', 'either of two folders']);
    expect(await bash('cd packages/lib && rg addTax')).toContain('`addTax`');
  });

  it('gets none when the names were searched for in two checkouts, since one index answers', async () => {
    await published();
    const other = checkout();
    try {
      expect(await bash(`rg addTax packages; rg greet ${other}`)).toBeUndefined();
      expect(logged()).toMatchObject([{ why: 'either of two folders' }]);
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it('gets none, and no failure, where no index was published', async () => {
    expect(await bash('rg addTax')).toBeUndefined();
    expect(said).toEqual([]);
    expect(logged()).toMatchObject([{ did: 'left', why: 'no index' }]);
  });
});

describe('a search the note cannot answer', () => {
  it('is left when nothing it names is on the disk, whatever is searched beside it', async () => {
    await published();
    expect(await bash('rg addTax gone')).toBeUndefined();
    expect(logged()).toMatchObject([{ did: 'left', why: 'not on disk' }]);
    expect(await bash('rg addTax gone packages')).toBeDefined();
  });

  it('is left with the reason on stderr, and exit 0, when the index fails under the question', async () => {
    await published();
    const broken = vi.spyOn(symbol, 'files').mockRejectedValue(new Error('the index is torn'));
    expect(await bash('rg addTax')).toBeUndefined();
    broken.mockRestore();
    expect(said.join('')).toContain('variance hook: the index is torn');
  });
});

describe('the names a command searches for', () => {
  const names = (command: string): readonly string[] => searchedBy(command, '/w', '/home').map(({ name }) => name);

  it('are the alternatives of its pattern that are identifiers', () => {
    expect(names(`rg -n '\\bone\\b|two\\(|three four|^five$' src`)).toEqual(['one', 'two', 'five']);
    expect(names(`rg '\\b(?:one|two)\\b|x' a; rg '\\b(?:one|two)\\b' a; rg '^(three|four)$' a`)).toEqual(['x', 'one', 'two', 'three', 'four']);
    expect(names(`rg 'get(One|Two)' a; rg '(one|two)Three' a; rg '[one|two]' a`)).toEqual([]);
    expect(names(`grep -rn "one\\|two" src`)).toEqual(['one', 'two']);
  });

  it('are found past options and their values, in either program and in git', () => {
    expect(names(`rg -g '*.ts' --type ts -A3 -B 2 --max-count=1 one src`)).toEqual(['one']);
    expect(names(`grep -rnE --include='*.ts' --exclude-dir dist one src`)).toEqual(['one']);
    expect(names(`rg --hyperlink-format none --type-clear ts one src; git grep --max-depth 2 two`)).toEqual(['one', 'two']);
    expect(names('LC_ALL=C git grep -n -e one -e two -- src')).toEqual(['one', 'two']);
  });

  it('come from every search of a line, less those that filter output or list what does not match', () => {
    expect(names('cd a && rg one | rg two; git log | grep three; rg -v four src; rg --files five; grep -rL six src; echo six; rg -L seven')).toEqual(['one', 'seven']);
  });

  it('are none where a quote is left open or a file holds the patterns', () => {
    expect(names("rg one # it's")).toEqual([]);
    expect(names('rg -f patterns src')).toEqual([]);
  });

  it('are looked up where the line stands, by the directory the host reports before a `cd` or after it', () => {
    const readings = (command: string): unknown => searchedBy(command, '/w', '/home')[0]?.readings;
    expect(readings("rg one 'src/*.ts'")).toEqual([['/w/src']]);
    expect(readings('rg one src lib/a.ts')).toEqual([['/w/src', '/w/lib/a.ts']]);
    expect(readings('cd a && rg one src')).toEqual([['/w/a/src'], ['/w/src']]);
    expect(readings('cd -- a && rg one')).toEqual([['/w/a'], ['/w']]);
    expect(readings('cd ~/a && rg one')).toEqual([['/home/a']]);
    expect(readings('cd "$D" && cd /b && cd c && rg one')).toEqual([['/b/c']]);
    expect(readings('rg one "$D" src')).toEqual([['/w/src']]);
    expect(readings('rg one "$D"')).toBeUndefined();
    for (const unknown of ['cd "$D"', 'cd -', 'cd ~bob/x', 'cd a*']) expect(readings(`${unknown} && rg one src`)).toBeUndefined();
  });
});
