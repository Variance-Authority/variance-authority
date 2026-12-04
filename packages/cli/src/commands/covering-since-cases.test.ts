import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readFlags } from '../args.js';
import { parseCoveringArgs, type ParsedCovering } from '../covering-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import type { Covering, StatedChange } from './covering.js';
import { formatCovering } from './covering-text.js';
import { coveringAnswer } from './covering-suites.js';
import { stoodOn } from './covering-since.js';
import { indexOutput } from './index-command.js';

/**
 * `total.test.ts` enters `applyDiscount` alone; `flow.test.tsx` enters it, `round` and `rate`.
 * `src/setup.ts` and `tiers` in `src/total.ts` ran while their module loaded, and no graph names who
 * loaded them.
 */
const INDEX = {
  tests: [
    { id: 'near', file: 'total.test.ts', name: 'discounts' },
    { id: 'far', file: 'flow.test.tsx', name: 'checks out' },
  ],
  modules: [
    {
      file: 'src/total.ts',
      blocks: [
        { kind: 'function', name: 'applyDiscount', path: 'entry', startLine: 10, endLine: 20, source: true, crossings: [{ test: 0, distance: 1 }, { test: 1, distance: 6 }] },
        { kind: 'function', name: 'round', path: 'entry', startLine: 30, endLine: 34, source: true, crossings: [{ test: 1, distance: 3 }] },
        { kind: 'statement', name: 'tiers', path: 'entry', startLine: 36, endLine: 38, source: true, loaded: true, crossings: [{ test: 1, distance: 2 }] },
      ],
    },
    {
      file: 'src/tax.ts',
      blocks: [{ kind: 'function', name: 'rate', path: 'entry', startLine: 1, endLine: 10, source: true, crossings: [{ test: 1, distance: 2 }] }],
    },
    {
      file: 'src/setup.ts',
      blocks: [{ kind: 'statement', name: 'config', path: 'entry', startLine: 1, endLine: 5, source: true, loaded: true, crossings: [{ test: 1, distance: 2 }] }],
    },
  ],
};

const git = (at: string, args: readonly string[]): string => execFileSync('git', args, { cwd: at, encoding: 'utf8', stdio: 'pipe' }).trim();

const parse = (argv: readonly string[]): ParsedCovering =>
  parseCoveringArgs(readFlags(argv, 'covering', flagsFor('covering'), synopsisFor('covering')));

const ask = (argv: readonly string[]) => coveringAnswer(parse(argv)) as Promise<Covering>;

/**
 * Asked from a failing test's side: which changes since the last green
 * commit its cases stood on. The diff names every changed file; the answer
 * names the ones the cases reached, each with the commits that changed it.
 */
describe('asking which changes since a commit a test file stood on', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  /** A checkout on `main` with its source index published, the case index outside it, and a branch to commit the change on. */
  async function checkout(): Promise<{ root: string; execution: string }> {
    const root = await mkdtemp(join(tmpdir(), 'variance-covering-since-cases-'));
    await mkdir(join(root, 'src'), { recursive: true });
    git(root, ['init', '--quiet', '--initial-branch', 'main']);
    git(root, ['config', 'user.email', 'fixture@example.test']);
    git(root, ['config', 'user.name', 'Fixture']);
    const body = Array.from({ length: 40 }, (_, at) => `const line${at + 1} = ${at + 1};`).join('\n');
    await writeFile(join(root, 'src/total.ts'), `${body}\n`);
    await writeFile(join(root, 'src/tax.ts'), `${body}\n`);
    await writeFile(join(root, 'src/setup.ts'), `${body}\n`);
    await writeFile(join(root, 'README.md'), 'notes\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '--quiet', '-m', 'first']);
    git(root, ['switch', '--quiet', '-c', 'work']);
    // The pipeline publishes the source index before `covering` reads the graph; CI refuses to build one in the question.
    await indexOutput({ cwd: root });
    const dir = await mkdtemp(join(tmpdir(), 'variance-covering-since-cases-index-'));
    const execution = join(dir, 'cases.json');
    await writeFile(execution, JSON.stringify(INDEX));
    process.chdir(root);
    return { root, execution };
  }

  const edit = async (root: string, file: string, ...lines: readonly number[]): Promise<void> => {
    const text = (await readFile(join(root, file), 'utf8')).split('\n');
    for (const line of lines) text[line - 1] = `${text[line - 1] ?? ''} // edited`;
    await writeFile(join(root, file), text.join('\n'));
  };

  const commit = (root: string, subject: string): string => {
    git(root, ['commit', '--quiet', '-am', subject]);
    return git(root, ['rev-parse', 'HEAD']);
  };

  it('lists the changed regions its cases stood on alone, with the commit that changed them, and counts the files they did not reach', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/total.ts', 12, 31);
    const discount = commit(root, 'feat: discount by tier');
    await edit(root, 'src/tax.ts', 3);
    await edit(root, 'README.md', 1);
    commit(root, 'feat: tax by region');

    const answer = await ask(['--since', 'main', '--cases', 'total.test.ts', '--execution', execution]);

    expect(answer.changed?.map((file) => [file.file, file.regions.map((region) => region.name), file.commits?.map((change) => change.commit)]))
      .toEqual([['src/total.ts', ['applyDiscount'], [discount]]]);
    expect(answer.unreached).toEqual({ files: 1, unknown: 1 });
    const text = formatCovering(answer, 'text', Date.now());
    expect(text).toContain('The cases stood on 1 of 3 files changed since main: 1 changed region.');
    expect(text).toContain(`  changed by ${discount.slice(0, 12)} feat: discount by tier`);
    expect(text).toContain('10-20 function applyDiscount');
    expect(text).toContain('1 other file changed since main was not reached by the cases, and the record cannot say whether they reached 1 more.');
    expect(text).not.toMatch(/src\/tax\.ts|README\.md|function round|nothing covered/u);
    expect(JSON.parse(formatCovering(answer, 'json', Date.now())).unreached).toEqual({ files: 1, unknown: 1 });
    const refs = formatCovering(answer, 'refs', Date.now());
    expect(refs).toContain('The cases stood on 1 of 3 files changed since main: 1 changed region.');
    expect(refs).toContain(`  changed by ${discount.slice(0, 12)} feat: discount by tier`);
    expect(refs).not.toMatch(/src\/tax\.ts|README\.md/u);
  });

  it('counts in its summary every region it lists, never 0 beside one', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/total.ts', 12, 31);
    await edit(root, 'src/tax.ts', 3);
    commit(root, 'feat: both');

    const text = formatCovering(await ask(['--since', 'main', '--cases', 'flow.test.tsx', '--execution', execution]), 'text', Date.now());

    expect(text).toContain('The cases stood on 2 of 2 files changed since main: 3 changed regions.');
    expect(text).not.toMatch(/ 0 /u);
  });

  /** The lines of the text and the refs answers that name the change. */
  const changeLines = (answer: Covering): readonly (readonly string[])[] =>
    (['text', 'refs'] as const).map((format) => formatCovering(answer, format, Date.now()).split('\n').filter((line) => line.includes('changed since main')));

  it('says in one line that the cases stood on none of the change', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/tax.ts', 3);
    commit(root, 'feat: tax by region');

    const answer = await ask(['--since', 'main', '--cases', 'total.test.ts', '--execution', execution]);

    expect(answer.changed).toEqual([]);
    const line = 'The cases stood on none of the 1 file changed since main, so no change the record saw explains them.';
    expect(changeLines(answer)).toEqual([[line], [line]]);
  });

  it('never says no change explains the red while a changed file has no row in the record', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/tax.ts', 3);
    await writeFile(join(root, 'src/tier.ts'), 'export const tier = 1;\n');
    commit(root, 'feat: tax by region');

    const answer = await ask(['--since', 'main', '--cases', 'total.test.ts', '--execution', execution]);

    expect(answer.unreached).toEqual({ files: 1, unknown: 1 });
    const line = 'The cases stood on none of the 1 recorded file changed since main, and the record cannot say whether they reached 1 more.';
    expect(changeLines(answer)).toEqual([[line], [line]]);
  });

  it('neither lists nor clears a changed region that ran while its module loaded, when no graph names who loaded it', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/setup.ts', 2);
    commit(root, 'feat: config');

    const answer = await ask(['--since', 'main', '--cases', 'total.test.ts', '--execution', execution]);

    expect(answer.changed).toEqual([]);
    expect(answer.unreached).toEqual({ files: 0, unknown: 1 });
    const line = 'The record cannot say whether the cases reached any of the 1 file changed since main.';
    expect(changeLines(answer)).toEqual([[line], [line]]);
  });

  it('counts a recorded file changed outside every recorded region as one the record cannot say of', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/tax.ts', 20);
    commit(root, 'feat: a new tax helper');

    const answer = await ask(['--since', 'main', '--cases', 'total.test.ts', '--execution', execution]);

    expect(answer.unreached).toEqual({ files: 0, unknown: 1 });
    const line = 'The record cannot say whether the cases reached any of the 1 file changed since main.';
    expect(changeLines(answer)).toEqual([[line], [line]]);
  });

  it('says of a listed file how many of its changes the record cannot say the cases reached', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/total.ts', 12, 37, 40);
    commit(root, 'feat: tiers');

    const answer = await ask(['--since', 'main', '--cases', 'total.test.ts', '--execution', execution]);

    expect(answer.changed?.map((file) => [file.file, file.regions.map((region) => region.name), file.unknown])).toEqual([['src/total.ts', ['applyDiscount'], 2]]);
    expect(formatCovering(answer, 'text', Date.now())).toContain('  and 2 more changes here the record cannot say whether the cases reached');
    expect(formatCovering(answer, 'refs', Date.now())).toContain('  and 2 more changes here the record cannot say whether the cases reached');
  });

  it('closes a listed change whose other files the record cannot say of with that alone, and no measured count', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/total.ts', 12);
    await edit(root, 'README.md', 1);
    commit(root, 'feat: discount and notes');

    const answer = await ask(['--since', 'main', '--cases', 'total.test.ts', '--execution', execution]);

    expect(answer.unreached).toEqual({ files: 0, unknown: 1 });
    const line = 'The record cannot say whether the cases reached the 1 other file changed since main.';
    for (const format of ['text', 'refs'] as const) expect(formatCovering(answer, format, Date.now()).split('\n')).toContain(line);
  });

  it('names a reached file no commit since the ref changed as changed in the working tree', async () => {
    const { root, execution } = await checkout();
    await edit(root, 'src/total.ts', 12);

    const text = formatCovering(await ask(['--since', 'main', '--cases', 'total.test.ts', '--execution', execution]), 'text', Date.now());

    expect(text).toContain('  changed in the working tree, in no commit since main');
  });
});

/**
 * A case that ran a region in the text an edit replaced is a suspect, not a
 * witness: only a record layered over two texts carries the flag, so the
 * reading is pinned on the stated change itself.
 */
describe('a changed region the cases ran only in the text an edit replaced', () => {
  const near = { id: 'near', file: 'total.test.ts', name: 'discounts' };
  const changed: readonly StatedChange[] = [
    { file: 'src/fee.ts', recorded: true, cases: [], regions: [{ kind: 'function', name: 'fee', startLine: 1, endLine: 10, tests: [], passengers: [], overwritten: [near] }] },
    { file: 'src/total.ts', recorded: true, cases: [], regions: [{ kind: 'function', name: 'applyDiscount', startLine: 10, endLine: 20, tests: [{ ...near, distance: 1 }], passengers: [] }] },
  ];
  const lines = new Map([['src/fee.ts', [{ start: 3, end: 3 }]], ['src/total.ts', [{ start: 12, end: 12 }]]]);

  it('is listed as overwritten, apart from the regions they entered, and counted apart in the summary', () => {
    const stood = stoodOn(changed, lines);
    expect(stood.changed?.map((file) => file.regions.map((region) => [region.name, region.stood]))).toEqual([[['fee', 'overwritten']], [['applyDiscount', 'entered']]]);

    const answer: Covering = { since: 'main', from: 'cases.json', ...stood, cases: { asked: ['total.test.ts'], tests: [near] } } as unknown as Covering;
    expect(JSON.parse(formatCovering(answer, 'json', Date.now())).changed[0].regions[0].stood).toBe('overwritten');
    const summary = 'The cases stood on 2 of 2 files changed since main: 1 changed region, and 1 they ran only in the text an edit replaced.';
    const text = formatCovering(answer, 'text', Date.now());
    expect(text).toContain(summary);
    expect(text).toContain('  1-10 function fee — overwritten, not entered:');
    const refs = formatCovering(answer, 'refs', Date.now());
    expect(refs).toContain(summary);
    expect(refs).toMatch(/^ {2}1-10 function fee overwritten:/mu);
  });
});

/**
 * Text inserted right after a region is charged to the gap, the region's last
 * line and the one after it: the region holds the first, and no region the second.
 */
describe('a changed range a recorded region holds only part of', () => {
  const near = { id: 'near', file: 'total.test.ts', name: 'discounts' };
  const changed: readonly StatedChange[] = [
    { file: 'src/total.ts', recorded: true, cases: [], regions: [{ kind: 'function', name: 'applyDiscount', startLine: 10, endLine: 20, tests: [{ ...near, distance: 1 }], passengers: [] }] },
  ];

  it('counts the lines past the region as a change the record cannot say the cases reached', () => {
    const stood = stoodOn(changed, new Map([['src/total.ts', [{ start: 20, end: 21 }]]]));

    expect(stood.changed?.map((file) => [file.file, file.unknown])).toEqual([['src/total.ts', 1]]);
  });

  it('counts a changed range a region splits in two as one change', () => {
    const stood = stoodOn(changed, new Map([['src/total.ts', [{ start: 8, end: 22 }]]]));

    expect(stood.changed?.map((file) => [file.file, file.unknown])).toEqual([['src/total.ts', 1]]);
  });
});
