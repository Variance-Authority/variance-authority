import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense';
import { testCoverageFile } from '@variance-authority/sense/test-selection';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { committedCheckout, repository } from './committed-checkout.fixture.js';

// `scan` loops over a text between two comments, `table.ts` is left out whole, and `crossed.ts` has a comment
// without its other half. One real run records all three.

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
      // `select` prints the files it skips: the one that loaded the table is not among them.
      let skipped = '';
      await main(['select', '--since', 'HEAD'], { out: (text) => { skipped += text; }, err: () => {} });
      expect(skipped.trim()).toBe('src/scan.test.ts');
    } finally {
      await writeFile(join(root, 'src/table.ts'), FILES['src/table.ts']);
    }
  });

  it('a story holds what follows the loop, and is not full', async () => {
    const story = await said('story', '--file', 'src/scan.test.ts', '--name', 'counts');
    expect(story).toContain('note');
    expect(story).not.toMatch(/full|stopped/);
  });
});
