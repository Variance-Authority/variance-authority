import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { committedCheckout, repository } from './committed-checkout.fixture.js';

// `scan` loops over a text between two comments, `table.ts` is left out whole, and `crossed.ts` has a comment
// without its other half. `mixed.ts` leaves out one of its two functions, which reads a value of its own and one of
// `limit.ts`. One real run records them all.

/** What `covering` never says: disabled code is in no region of its own, and the code around it answers. */
const SPOKEN = /left out|leaves (?:it|nothing|the changed code)|no case covered|no case ran|unwalked/;

/** The ranges of a `covering --file` answer this reads. */
interface Listed { readonly startLine: number; readonly endLine: number; readonly tests: readonly { readonly name: string; readonly loaded?: true }[] }

const casesAt = (ranges: readonly Listed[], line: number): readonly string[] =>
  ranges.filter(({ startLine, endLine }) => startLine <= line && line <= endLine).flatMap(({ tests }) => tests.map(({ name }) => name)).sort();

const SCAN = `import { note } from './note.js';

export function scan(text: string): number {
  if (text === '') return 0;
  let words = 0;
  /* variance-disable -- every character of a text passes here */
  for (let at = 0; at < text.length; at += 1) {
    if (text.charCodeAt(at) === 32) words += 1;
  }
  /* variance-enable */
  return note(words);
}
`;

const FILES = {
  'package.json': '{ "name": "left-out-fixture", "private": true, "type": "module" }\n',
  'vitest.config.ts': `import { withTestSelection } from '@variance-authority/sense/vitest';
import { defineConfig } from 'vitest/config';

export default withTestSelection(defineConfig({ test: { include: ['src/*.test.ts'] } }));
`,
  'src/note.ts': 'export function note(words: number): number {\n  return words;\n}\n',
  'src/scan.ts': SCAN,
  'src/table.ts': '/* variance-disable */\nexport const double = (value: number): number => value * 2;\nexport const half = (value: number): number => value / 2;\n',
  'src/crossed.ts': 'export function crossed(value: number): number {\n  // variance-disable\n  return value;\n}\n',
  'src/limit.ts': 'export const LIMIT = 3;\n',
  'src/mixed.ts': `import { LIMIT } from './limit.js';

const STEP = 2;
export const NAME = 'mixed';
// variance-disable
export function hot(value: number): number {
  return value * STEP + LIMIT;
}
// variance-enable
export function named(): string {
  return NAME;
}
`,
  'src/total.ts': `/* variance-disable */ export function applyDiscount(price: number): number {
  return price * 0.8;
} /* variance-enable */
export function round(price: number): number {
  return Math.round(price);
}
`,
  'src/total.test.ts': `import { expect, it } from 'vitest';
import { applyDiscount, round } from './total.js';

it('discounts', () => expect(applyDiscount(10)).toBe(8));
it('rounds', () => expect(round(1.6)).toBe(2));
`,
  'src/hot.test.ts': `import { expect, it } from 'vitest';
import { hot } from './mixed.js';

it('is hot', () => expect(hot(2)).toBe(7));
`,
  'src/named.test.ts': `import { expect, it } from 'vitest';
import { named } from './mixed.js';

it('is named', () => expect(named()).toBe('mixed'));
`,
  'src/scan.test.ts': `import { expect, it } from 'vitest';
import { scan } from './scan.js';

it('counts', () => expect(scan('a b '.repeat(100_000))).toBe(200_000));
it('counts nothing', () => expect(scan('')).toBe(0));
`,
  'src/table.test.ts': `import { expect, it } from 'vitest';
import { crossed } from './crossed.js';
import { double } from './table.js';

it('doubles', () => expect(double(2)).toBe(4));
it('crosses', () => expect(crossed(2)).toBe(2));
`,
};

/** `applyDiscount` ends, between the comments, on the line above `round`: one edit of both is one git hunk. */
const TOTAL = FILES['src/total.ts'];

describe('code a comment leaves out, over a recorded run', () => {
  const cwd = process.cwd();
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  let root: string;
  let cache: string;

  const said = async (...argv: string[]): Promise<string> => {
    let out = '';
    let err = '';
    await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
    expect(err).toBe('');
    return out;
  };

  /** What `read` says while `file` holds `text`, which is put back after. */
  const during = async <T>(file: keyof typeof FILES, text: string, read: () => Promise<T>): Promise<T> => {
    expect(text).not.toBe(FILES[file]);
    await writeFile(join(root, file), text);
    try {
      return await read();
    } finally {
      await writeFile(join(root, file), FILES[file]);
    }
  };

  /** The test files `select` runs for the edit: it prints the ones it skips. */
  const selected = async (): Promise<readonly string[]> => {
    let skipped = '';
    await main(['select', '--since', 'HEAD'], { out: (text) => { skipped += text; }, err: () => {} });
    const skips = new Set(skipped.split('\n'));
    return Object.keys(FILES).filter((file) => file.endsWith('.test.ts') && !skips.has(file)).sort();
  };

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-left-out-cache-'));
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
    root = await committedCheckout('variance-left-out-', FILES);
    const vitest = (env: NodeJS.ProcessEnv) => promisify(execFile)(
      process.execPath,
      [resolve(repository, 'node_modules/vitest/vitest.mjs'), 'run'],
      { cwd: root, env: { ...process.env, ...env } },
    );
    await vitest({ VARIANCE_AUTHORITY_COVERAGE: testCoverageFile(root) });
    await vitest({ VARIANCE_AUTHORITY_STORY: '1' });
    await updateSourceIndex(root);
    process.chdir(root);
  }, 120_000);

  afterAll(async () => {
    process.chdir(cwd);
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([root, cache].map((path) => rm(path, { recursive: true, force: true })));
  });

  it('`covering` answers a line of disabled code with the cases that entered the code around it', async () => {
    const line = await said('covering', '--file', 'src/scan.ts', '--line', '8');
    expect(line).toContain('counts');
    expect(line).not.toMatch(SPOKEN);
    const whole = await said('covering', '--file', 'src/table.ts', '--line', '3');
    expect(whole).toContain('doubles');
    expect(whole).not.toMatch(SPOKEN);
  });

  it('`covering` lists the cases that loaded a file on its disabled functions, and says nothing of the comment', async () => {
    const listed = JSON.parse(await said('covering', '--file', 'src/mixed.ts', '--format', 'json')) as { leftOut?: unknown; ranges: Listed[] };
    expect(listed.leftOut).toBeUndefined();
    expect(casesAt(listed.ranges, 7)).toEqual(['is hot', 'is named']);
    expect(casesAt(listed.ranges, 11)).toEqual(['is named']);
  });

  it.each([
    ['the last line of one and the first of the other', TOTAL.replace('} /* variance-enable', '}  /* variance-enable').replace('round(price: number)', 'round(price: number, _by = 1)')],
    ['the bodies too', TOTAL.replace('* 0.8;\n}', '* 0.7;\n} ').replace('round(price: number): number {\n  return Math.round(price)', 'round(price: number, by = 1): number {\n  return Math.round(price * by)')],
  ])('`covering --file` never takes a function under a disabled one for disabled, when one edit joins them: %s', async (_, text) => {
    const { leftOut, ranges } = JSON.parse(await during('src/total.ts', text, () => said('covering', '--file', 'src/total.ts', '--format', 'json'))) as { leftOut?: unknown; ranges: Listed[] };
    expect(leftOut).toBeUndefined();
    // `round`'s first and last lines are the module's too, so the case that loaded the file is on them, marked as that.
    const called = ranges.map((range) => ({ ...range, tests: range.tests.filter(({ loaded }) => loaded !== true) }));
    for (const line of [4, 5, 6]) expect(casesAt(called, line)).toEqual(['rounds']);
    expect(casesAt(ranges, 5)).toEqual(['rounds']);
    for (const line of [1, 2].filter((at) => text.split('\n')[at - 1] === TOTAL.split('\n')[at - 1])) expect(casesAt(ranges, line)).toEqual(['discounts', 'rounds']);
  });

  it('`covering --function` of a disabled function says the record holds none of that name', async () => {
    await expect(said('covering', '--file', 'src/mixed.ts', '--function', 'hot')).rejects.toThrow(/hot/);
  });

  it('`covering` answers alike while a comment stands, was removed, or was added since the run', async () => {
    const gone = await during('src/scan.ts', SCAN.replace(/ {2}\/\* variance-.*\n/g, ''), () => said('covering', '--file', 'src/scan.ts', '--line', '7'));
    expect(gone).toContain('counts');
    expect(gone).not.toMatch(SPOKEN);
    const added = await during('src/note.ts', 'export function note(words: number): number {\n  // variance-disable\n  return words;\n  // variance-enable\n}\n',
      () => said('covering', '--file', 'src/note.ts', '--line', '3'));
    expect(added).toContain('counts');
    expect(added).not.toMatch(SPOKEN);
  });

  it('`grow` names a comment with no other half, and that the file is recorded whole', async () => {
    expect(await said('grow', '--file', 'src/crossed.ts')).toContain('The comment at line 2 of src/crossed.ts leaves nothing out, so a run records the whole file: ');
    expect(await said('covering', '--file', 'src/crossed.ts')).not.toMatch(SPOKEN);
  });

  it('`grow` says the lines as left out', async () => {
    const grown = await said('grow', '--file', 'src/scan.ts');
    expect(grown).toContain('Lines 6-10 of src/scan.ts were left out of the recording by a comment');
  });

  it('an edit inside selects the cases that entered the code around it', async () => {
    await writeFile(join(root, 'src/scan.ts'), (await readFile(join(root, 'src/scan.ts'), 'utf8')).replace('=== 32', '=== 33'));
    try {
      const since = await said('covering', '--since', 'HEAD');
      expect(since).toContain('counts');
      expect(since).not.toMatch(/no case covered|unwalked/);
      expect(since).not.toMatch(SPOKEN);
      const line = await said('covering', '--file', 'src/scan.ts', '--line', '8');
      expect(line).toContain('Line 8 of src/scan.ts was written since the recording');
      expect(line).not.toContain('left out');
    } finally {
      await writeFile(join(root, 'src/scan.ts'), SCAN);
    }
  });

  it('an edit to a function of a file left out selects every case that loaded the file', async () => {
    await writeFile(join(root, 'src/table.ts'), FILES['src/table.ts'].replace('value * 2', 'value * 3'));
    try {
      const since = await said('covering', '--since', 'HEAD');
      expect(since).not.toMatch(SPOKEN);
      expect(since).toContain('doubles');
      expect(since).not.toMatch(/no case covered|unwalked/);
      expect(await selected()).toEqual(['src/table.test.ts']);
    } finally {
      await writeFile(join(root, 'src/table.ts'), FILES['src/table.ts']);
    }
  });

  const MIXED = FILES['src/mixed.ts'];
  const LOADED = ['src/hot.test.ts', 'src/named.test.ts'];

  it.each<[string, keyof typeof FILES, string]>([
    ['the left-out function and a value beside it', 'src/mixed.ts', MIXED.replace('* STEP', '- STEP').replace("'mixed'", "'other'")],
    ['the left-out function and a new export', 'src/mixed.ts', `${MIXED.replace('* STEP', '- STEP')}export const added = 1;\n`],
    ['a value of the file the left-out function reads', 'src/mixed.ts', MIXED.replace('STEP = 2', 'STEP = 4')],
    ['a value of another file the left-out function reads', 'src/limit.ts', 'export const LIMIT = 4;\n'],
  ])('an edit to %s selects every test that loaded it', async (_, file, text) => {
    expect(await during(file, text, selected)).toEqual(LOADED);
  });

  it('an edit to the recorded function beside a left-out one selects the cases that entered it', async () => {
    expect(await during('src/mixed.ts', MIXED.replace('return NAME', 'return `${NAME}`'), selected)).toEqual(['src/named.test.ts']);
  });

  it('no command says that no case runs left-out code, or that a case is the only one to', async () => {
    await during('src/table.ts', FILES['src/table.ts'].replace('value * 2', 'value * 3'), async () => {
      const review = await said('review', '--since', 'HEAD');
      expect(review).not.toMatch(/left out|leaves it/);
      expect(review).toMatch(/1 \(0\) +ran only while its module loaded/);
      expect(review).not.toMatch(/[1-9]\d* no case covered|only witness/);
      const grown = await said('grow', '--since', 'HEAD');
      expect(grown).not.toContain('Left out:');
      expect(grown).toContain('src/table.ts were left out of the recording by a comment');
      // The file's one region stands on disabled lines alone, so there is nothing of it to test.
      expect(grown).not.toMatch(/src\/table\.ts:2-3/);
      expect(grown).not.toMatch(/no case runs|A run recorded over/);
      expect(await said('covering', '--since', 'HEAD')).not.toMatch(/no case covered|only witness/);
    });
  });

  it('`grow --since` still names a region that holds disabled lines beside recorded ones, and says which are disabled', async () => {
    for (const [file, from, to, region, lines] of [
      ['src/scan.ts', 'let words = 0', 'let words = 0 + 0', 'src/scan.ts:3-12 scan', '6-10'],
      ['src/mixed.ts', 'STEP + LIMIT', 'STEP + LIMIT + 1', 'src/mixed.ts:1-12 (module)', '5-9'],
    ] as const) {
      const grown = await during(file, FILES[file].replace(from, to), () => said('grow', '--since', 'HEAD'));
      expect(grown).toContain(region);
      expect(grown).toContain(`Lines ${lines} of ${file} were left out of the recording by a comment`);
      expect(grown).toContain('unguarded: none');
    }
  });

  it('`grow` over a folder gives left-out functions no grade, and counts them apart from those no case runs', async () => {
    const answer = JSON.parse(await said('grow', '--file', 'src', '--format', 'json')) as {
      grades: { scopes: { path: string; counts: number[] }[] };
      leftOut?: number;
      unstoried: { unrun: number };
      functions: { file: string; name: string; grade?: string }[];
    };
    expect(answer.leftOut).toBe(4);
    expect(answer.unstoried.unrun).toBe(0);
    // The top level of `table.ts` is in no grade either: `limit.ts` alone stands at F, since no test imports it itself.
    expect(answer.grades.scopes.filter(({ counts }) => counts[0]! > 0).map(({ path }) => path)).toEqual(['src/limit.ts', 'src']);
    expect(answer.functions.find(({ name }) => name === 'named')?.grade).toBeDefined();
    const text = await said('grow', '--file', 'src');
    expect(text).toContain('A comment leaves 4 functions out of the recording: no grade or count here says whether a case runs them.');
  });

  it('`grow` over a folder reads the comments the run was recorded with, after a commit that removes them', async () => {
    const git = (...args: string[]) => promisify(execFile)('git', args, { cwd: root });
    await writeFile(join(root, 'src/table.ts'), FILES['src/table.ts'].replace('/* variance-disable */\n', ''));
    await git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qam', 'record it');
    try {
      expect(JSON.parse(await said('grow', '--file', 'src', '--format', 'json'))).toMatchObject({ leftOut: 4, unstoried: { unrun: 0 } });
    } finally {
      await git('reset', '-q', '--hard', 'HEAD~1');
    }
  });

  it('a story holds what follows the loop, and is not full', async () => {
    const story = await said('story', '--file', 'src/scan.test.ts', '--name', 'counts');
    expect(story).toContain('note');
    expect(story).not.toMatch(/full|stopped/);
  });
});
