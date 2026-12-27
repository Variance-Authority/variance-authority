import { mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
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

const write = (path: string, text: string): void => writeFileSync(join(root, path), text);

/** Puts a file with a date of long ago in the place of the one at `path`. */
const swap = (path: string, text: string): void => {
  write('draft', text);
  utimesSync(join(root, 'draft'), 1, 1);
  renameSync(join(root, 'draft'), join(root, path));
};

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
    expect(note).not.toContain('docs_');
    expect(note).toMatch(/\nSnapshot \S+ may miss later changes: run `variance index`\./);
    expect(note.length).toBeLessThan(700);
    expect(logged()).toMatchObject([{ did: 'note', names: ['addTax'] }]);
  });

  it('opens on where the name is declared, then says what `ask uses` does, word for word', async () => {
    await published();
    const [headline] = (await run(['ask', 'uses', '--name', 'greet'])).out.split('\n').filter((line) => line.startsWith('`greet`'));
    expect((await bash('grep -rn "greet(" apps'))?.split('\n')[0]).toBe(`packages/lib/src/greet.ts:1: ${headline}`);
  });

  it('has a line for each of the first three names, and the commands for the first', async () => {
    await published();
    const note = await bash("rg 'addTax|greet|taxOf|formatPrice'");
    expect(note?.match(/^\S+: `\w+`/gm)).toHaveLength(3);
    expect(note).toContain('`variance ask uses --name addTax` lists the importers');
  });

  it('prints a command the shell passes on as written, whatever the name holds', async () => {
    root = checkout({ 'apps/app/src/store.ts': 'export const $store = 1;\n', 'apps/app/src/reads-store.ts': "import { $store } from './store.js';\nvoid $store;\n" });
    await published();
    expect(await bash("rg -F '$store'")).toContain("`variance ask uses --name '$store'` lists the importers");
  });

  it('says where its commands run and its paths start when the agent stands elsewhere in the checkout', async () => {
    await published();
    expect(await bash('rg addTax', { cwd: join(root, 'packages/lib') })).toContain(`\nFrom ${root}, where its paths start: \`variance ask uses --name addTax\``);
    expect(await bash('rg greet')).not.toContain('where its paths start');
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
    expect(logged()).toMatchObject([{ why: 'not imported' }]);
  });

  it('gets none when a barrel passes the name on and nothing imports it, since a barrel uses nothing', async () => {
    root = checkout({ 'apps/app/src/nobody.ts': 'export const nobody = 1;\n', 'apps/app/src/barrel.ts': "export { nobody } from './nobody.js';\n" });
    await published();
    expect(await bash('rg nobody')).toBeUndefined();
    expect(logged()).toMatchObject([{ why: 'not imported' }]);
  });

  it('gets none when another file only has a local of that name, since that is no import of it', async () => {
    root = checkout({ 'apps/app/src/lone.ts': 'export const lone = 1;\n', 'apps/app/src/binds.ts': 'const { lone } = JSON.parse("{}");\nconsole.log(lone);\n' });
    await published();
    expect(await bash('rg lone')).toBeUndefined();
    expect(logged()).toMatchObject([{ why: 'not imported' }]);
  });

  it('gets none when a file only passes its module on whole, since no import is by that name', async () => {
    root = checkout({ 'apps/app/src/lone.ts': 'export const lone = 1;\n', 'apps/app/src/whole.ts': "import * as all from './lone.js';\nconsole.log(all);\n" });
    await published();
    expect((await run(['ask', 'uses', '--name', 'lone'])).out).toContain('`lone` [const] is imported by name nowhere');
    expect(await bash('rg lone')).toBeUndefined();
    expect(logged()).toMatchObject([{ why: 'not imported' }]);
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

  it('gets none when the only imports are by a path that reaches no file, since none is of the declaration found', async () => {
    root = checkout({
      'apps/app/src/keeps.ts': 'function kept(): number {\n  return 1;\n}\nvoid kept();\n',
      'apps/app/src/reads.ts': "import { kept } from '@acme/lib/missing';\nexport const count = kept();\n",
    });
    await published();
    expect(await bash('rg kept')).toBeUndefined();
    expect(logged().at(-1)).toMatchObject({ why: 'not exported' });
  });

  it('gets none for an export whose only import is by a path that reaches no file, since none is credited with it', async () => {
    root = checkout({ 'apps/app/src/keeps.ts': 'export const kept = 1;\n', 'apps/app/src/reads.ts': "import { kept } from '@acme/lib/missing';\nexport const count = kept;\n" });
    await published();
    expect(await bash('rg kept')).toBeUndefined();
    expect(logged()).toMatchObject([{ why: 'not imported' }]);
  });

  it('gets none when it searches two checkouts, or may have, since one index answers', async () => {
    await published();
    const other = checkout();
    try {
      for (const line of [`rg addTax packages ${other}`, `rg addTax ${other} packages`, `cd ../${other.split('/').at(-1)} && rg addTax`]) expect(await bash(line), line).toBeUndefined();
      expect(new Set(logged().map(({ why }) => why))).toEqual(new Set(['either of two checkouts']));
    } finally {
      rmSync(other, { recursive: true, force: true });
    }
  });

  it.each<[string, () => void]>([
    ['the declaration moved down its file', () => write('packages/lib/src/internal/math.ts', '\n\nexport function addTax(amount: number): number {\n  return amount;\n}\n')],
    ['a file written before the index took the place of the declaring one, though its old line still spells the name', () => swap('packages/lib/src/internal/math.ts', '// addTax below\n\nexport function addTax(amount: number): number {\n  return amount;\n}\n')],
    ['a file written before the index took the place of an importing one', () => swap('apps/app/src/total.ts', 'export const total = 10;\n')],
    ['the declaring file is gone', () => rmSync(join(root, 'packages/lib/src/internal/math.ts'))],
    ['an importing file no longer imports it', () => write('apps/app/src/total.ts', 'export const total = 10;\n')],
  ])('gets none once %s, since the index would state what was as what is', async (_, change) => {
    await published();
    change();
    expect(await bash('rg addTax')).toBeUndefined();
    expect(logged()).toMatchObject([{ did: 'left', why: 'changed since the index' }]);
  });

  it('is given again once the index is published over the change', async () => {
    await published();
    write('packages/lib/src/internal/math.ts', '\n\nexport function addTax(amount: number): number {\n  return amount;\n}\n');
    await published();
    expect(await bash('rg addTax')).toContain('packages/lib/src/internal/math.ts:3: ');
  });

  it('is given while only a file it does not rest on changed', async () => {
    await published();
    write('packages/kit/src/orphan.ts', 'export const orphan = 2;\n');
    expect(await bash('rg addTax')).toContain('`addTax`');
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

  it('is left with the reason in the log, and exit 0, when the index fails under the question', async () => {
    await published();
    const broken = vi.spyOn(symbol, 'files').mockRejectedValue(new Error('the index is torn'));
    expect(await bash('rg addTax')).toBeUndefined();
    broken.mockRestore();
    expect(logged()).toMatchObject([{ did: 'left', why: 'no index', error: 'the index is torn' }]);
  });
});

describe('the names a command searches for', () => {
  const names = (command: string): readonly string[] => searchedBy(command, ['/w']).map(({ name }) => name);
  const places = (command: string, ...dirs: string[]): unknown => searchedBy(command, dirs)[0]?.places;

  it('are the alternatives of its pattern that are identifiers', () => {
    expect(names(`rg -n '\\bone\\b|two\\(|three four|^five$' src`)).toEqual(['one', 'two', 'five']);
    expect(names(`rg '\\b(?:one|two)\\b|x' a`)).toEqual(['x']);
    expect(names(`rg '\\b(?:one|two)\\b' a`)).toEqual(['one', 'two']);
    for (const text of ['get(One|Two)', '(one|two)Three', '[one|two]']) expect(names(`rg '${text}' a`), text).toEqual([]);
    expect(names(`grep -rn "one\\|two" src`)).toEqual(['one', 'two']);
    expect(names(`grep -rnE 'one|two' src`)).toEqual(['one', 'two']);
    expect(names('rg größe')).toEqual(['größe']);
  });

  it('are none where its program reads the bar between them as text', () => {
    for (const command of [`rg 'one\\|two' src`, `grep -rn 'one|two' src`, `git grep 'one|two'`, `rg -F 'one|two' src`, `fgrep 'one|two' src`]) expect(names(command), command).toEqual([]);
    expect(names('rg -F one src')).toEqual(['one']);
  });

  it('are read inside a group only where its program reads the parentheses as one', () => {
    expect(names(`grep '\\(one\\|two\\)' src`)).toEqual(['one', 'two']);
    expect(names(`grep -E '(one|two)' src`)).toEqual(['one', 'two']);
    for (const command of [`grep '(one)' src`, `git grep '(one)'`, `rg '\\(one\\)' src`]) expect(names(command), command).toEqual([]);
  });

  it('are read past options that take no value, in either program and in git', () => {
    for (const command of ['rg -n -w one', 'grep -rnE one src', 'git grep -n one', `rg '$one' src`]) expect(names(command), command).toHaveLength(1);
  });

  it('are none when the command is anything but one plain search', () => {
    const others = ['rg one | head', 'rg one; ls', 'rg one\nls', 'rg one > out', 'rg one 2>/dev/null', 'rg "$one"', 'rg $one', 'rg one $(ls)', 'rg one *.ts', 'rg one ~/a', 'rg one -g x', 'rg -A 3 one', 'rg -t ts one', 'rg -rn one', 'rg -e one', 'rg -v one', 'grep -L one src', 'rg --files one', "rg one # it's", 'echo one'];
    for (const command of others) expect(names(command), command).toEqual([]);
  });

  it('are looked for in each path, or where the command stands, by each directory it may have run in', () => {
    expect(places('rg one', '/w', '/w/a')).toEqual(['/w', '/w/a']);
    expect(places(`rg one src "a b" '/c'`, '/w')).toEqual(['/w/src', '/w/a b', '/c']);
  });
});
