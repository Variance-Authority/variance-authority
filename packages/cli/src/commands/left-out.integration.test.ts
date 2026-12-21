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

  it('`covering` names the cases that entered the code around a line, and says a comment leaves it out', async () => {
    const line = await said('covering', '--file', 'src/scan.ts', '--line', '8');
    expect(line).toContain('counts');
    expect(line).toContain('Lines 6-10 of src/scan.ts were left out of the recording by a comment');
    expect(await said('covering', '--file', 'src/scan.ts', '--line', '4')).not.toContain('left out');
    const whole = await said('covering', '--file', 'src/table.ts', '--line', '3');
    expect(whole).toContain('doubles');
    expect(whole).toContain('were left out of the recording by a comment');
  });

  it('`covering` says what the recording left out, not what the text asks for since', async () => {
    const removed = SCAN.replace(/ {2}\/\* variance-.*\n/g, '');
    try {
      await writeFile(join(root, 'src/scan.ts'), removed);
      const gone = await said('covering', '--file', 'src/scan.ts', '--line', '7');
      expect(gone).toContain('Lines 6-8 of src/scan.ts were left out of the recording by a comment');
      await writeFile(join(root, 'src/note.ts'), 'export function note(words: number): number {\n  // variance-disable\n  return words;\n  // variance-enable\n}\n');
      const added = await said('covering', '--file', 'src/note.ts', '--line', '3');
      expect(added).toContain('Lines 2-4 of src/note.ts are left out by a comment written since the recording');
      expect(added).not.toContain('left out of the recording');
    } finally {
      await writeFile(join(root, 'src/scan.ts'), SCAN);
      await writeFile(join(root, 'src/note.ts'), FILES['src/note.ts']);
    }
  });

  it('names a comment with no other half, and that the file is recorded whole', async () => {
    expect(await said('covering', '--file', 'src/crossed.ts')).toContain('The comment at line 2 of src/crossed.ts leaves nothing out, so a run records the whole file: ');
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
      // The comment stood there when the run was recorded, edited line or not.
      const line = await said('covering', '--file', 'src/scan.ts', '--line', '8');
      expect(line).toContain('were left out of the recording by a comment');
      expect(line).not.toContain('by a comment written since the recording');
    } finally {
      await writeFile(join(root, 'src/scan.ts'), SCAN);
    }
  });

  it('an edit to a function of a file left out selects every case that loaded the file', async () => {
    await writeFile(join(root, 'src/table.ts'), FILES['src/table.ts'].replace('value * 2', 'value * 3'));
    try {
      const since = await said('covering', '--since', 'HEAD');
      expect(since).toContain('1 left out of the recording');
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
      expect(review).toContain('a comment leaves it out of the recording');
      expect(review).not.toMatch(/[1-9]\d* no case covered|only witness/);
      const grown = await said('grow', '--since', 'HEAD');
      expect(grown).toContain('Left out: a comment keeps code of it out of every recording');
      expect(grown).not.toMatch(/no case runs|A run recorded over/);
      expect(await said('covering', '--since', 'HEAD')).not.toMatch(/no case covered|only witness/);
    });
  });

  it('`grow` over a folder gives left-out functions no grade, and counts them apart from those no case runs', async () => {
    const answer = JSON.parse(await said('grow', '--file', 'src', '--format', 'json')) as {
      grades: { scopes: { path: string; counts: number[] }[] };
      leftOut?: number;
      unstoried: { unrun: number };
      functions: { file: string; name: string; grade?: string }[];
    };
    expect(answer.leftOut).toBe(3);
    expect(answer.unstoried.unrun).toBe(0);
    // The top level of `table.ts` is in no grade either: `limit.ts` alone stands at F, since no test imports it itself.
    expect(answer.grades.scopes.filter(({ counts }) => counts[0]! > 0).map(({ path }) => path)).toEqual(['src/limit.ts', 'src']);
    expect(answer.functions.find(({ name }) => name === 'named')?.grade).toBeDefined();
    const text = await said('grow', '--file', 'src');
    expect(text).toContain('A comment leaves 3 functions out of the recording: no grade or count here says whether a case runs them.');
  });

  it('`grow` over a folder reads the comments the run was recorded with, after a commit that removes them', async () => {
    const git = (...args: string[]) => promisify(execFile)('git', args, { cwd: root });
    await writeFile(join(root, 'src/table.ts'), FILES['src/table.ts'].replace('/* variance-disable */\n', ''));
    await git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qam', 'record it');
    try {
      expect(JSON.parse(await said('grow', '--file', 'src', '--format', 'json'))).toMatchObject({ leftOut: 3, unstoried: { unrun: 0 } });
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
