import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { updateSourceIndex } from '@variance-authority/sense/published';
import type { LoadUse } from '@variance-authority/sense/coverage-count';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { atLoadLines, atLoadMarkdown } from './coverage-at-load-text.js';

const CLOCK = `import { freeze } from './freeze';

export const NOW = freeze(1);
export const later = () => freeze(2);
`;

const SETUP = `import { freeze } from './freeze';
import './shared';

freeze(0) && freeze(3);
`;

const SHARED = `import { freeze } from './freeze';

freeze(4);
`;

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

let cache: string;
let root: string;
let previous: string | undefined;

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-at-load-cache-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  root = await mkdtemp(join(tmpdir(), 'variance-at-load-'));
  execFileSync('git', ['init', '--quiet', root]);
  await writeFile(join(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
  await mkdir(join(root, 'src'));
  await writeFile(join(root, 'src/clock.ts'), CLOCK);
  await writeFile(join(root, 'src/freeze.ts'), 'export const freeze = (at: number) => at;\n');
  await writeFile(join(root, 'src/setup.ts'), SETUP);
  await writeFile(join(root, 'src/shared.ts'), SHARED);
  await writeFile(join(root, 'src/odd.ts'), SHARED);
  // No record holds the barrel, and `b.test.ts` is not in the checkout.
  await writeFile(join(root, 'src/index.ts'), "export * from './shared';\n");
  await writeFile(join(root, 'src/a.test.ts'), "import './index';\nimport './clock';\n");
  const at = testCoverageFile(root, { suite: 'unit' });
  await mkdir(dirname(at), { recursive: true });
  const tests = ['src/a.test.ts', 'src/b.test.ts'];
  await writeTestCoverage(at, {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: tests.map((file) => ({ file, complete: true, preconditions: [{ name: 'src/setup.ts', digest: digestString(SETUP) }] })),
    modules: [{
      file: 'src/clock.ts', sourceDigest: digestString(CLOCK), instrumented: true,
      blocks: [
        { ordinal: 0, kind: 'module', digest: digestString('module'), name: '', path: 'module', startLine: 1, endLine: 4, source: true, testFiles: tests, loadedBy: tests },
        { ordinal: 1, kind: 'function', digest: digestString('later'), name: 'later', path: 'entry', startLine: 4, endLine: 4, source: true, testFiles: ['src/a.test.ts'], loadedBy: [] },
      ],
    }, {
      file: 'src/setup.ts', sourceDigest: digestString(SETUP), instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: digestString('setup'), name: '', path: 'module', startLine: 1, endLine: 4, source: true, testFiles: tests, loadedBy: tests }],
    }, {
      file: 'src/shared.ts', sourceDigest: digestString(SHARED), instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: digestString('shared'), name: '', path: 'module', startLine: 1, endLine: 3, source: true, testFiles: tests, loadedBy: tests }],
    }, {
      // Cut without the region its text's call stands in.
      file: 'src/odd.ts', sourceDigest: digestString(SHARED), instrumented: true,
      blocks: [{ ordinal: 0, kind: 'function', digest: digestString('odd'), name: 'odd', path: 'entry', startLine: 1, endLine: 1, source: true, testFiles: tests, loadedBy: tests }],
    }, {
      file: 'src/page.vue', sourceDigest: digestString('<script>'), instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: digestString('page'), name: '', path: 'module', startLine: 1, endLine: 1, source: true, testFiles: tests, loadedBy: tests }],
    }],
  }, {
    index: encodeExecutionIndex({
      tests: tests.map((file) => ({ id: file, file, name: 'one', stopped: false })),
      modules: [{
        file: 'src/clock.ts',
        blocks: [{ kind: 'function', name: 'later', path: 'entry', startLine: 4, endLine: 4, source: true, crossings: [{ test: 0, distance: 1 }] }],
      }],
    }),
  });
  // In CI a command reads the source index and never makes it.
  await updateSourceIndex(root);
});

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(cache, { recursive: true, force: true });
  await rm(root, { recursive: true, force: true });
});

describe('coverage --at-load', () => {
  it('lists each use loading ran, with its line, its kind and its test files', async () => {
    const answer = await ask(['coverage', '--root', root, '--at-load']);

    expect(answer.err).toBe('');
    expect(answer.code).toBe(0);
    expect(answer.out).toContain('run as an imported module loads: 2 in 2 files\n');
    expect(answer.out).toMatch(/src\/clock\.ts:3\s+2\s+called\s+freeze\s+\.\/freeze/u);
  });

  it('lists what the setup file ran apart, and says which use may not have run', async () => {
    const answer = await ask(['coverage', '--root', root, '--at-load']);

    expect(answer.out).toContain('run as the setup loads: 2 in 1 file\n');
    expect(answer.out).toMatch(/src\/setup\.ts:4\s+2\s+called\s+freeze/u);
    expect(answer.out).toMatch(/src\/setup\.ts:4\s+2\s+maybe called\s+freeze/u);
  });

  it('keeps a module the setup imports with the test files that reach it, through a file no record holds', async () => {
    const answer = await ask(['coverage', '--root', root, '--at-load']);

    expect(answer.out.indexOf('src/shared.ts:3')).toBeGreaterThan(-1);
    expect(answer.out.indexOf('src/shared.ts:3')).toBeLessThan(answer.out.indexOf('run as the setup loads'));
  });

  it('gives every use to a program', async () => {
    const answer = await ask(['coverage', '--root', root, '--at-load', '--format', 'json']);

    expect(JSON.parse(answer.out)).toMatchObject({
      atLoad: {
        uses: [{ file: 'src/clock.ts', line: 3, name: 'freeze', kind: 'call', from: './freeze', testFiles: 2 }, { file: 'src/shared.ts', line: 3 }],
        setup: [{ file: 'src/setup.ts', line: 4, testFiles: 2 }, { file: 'src/setup.ts', line: 4, testFiles: 2, conditional: true }],
        unread: [{ file: 'src/odd.ts', why: 'its text has a region the record does not hold' }, { file: 'src/page.vue', why: 'it is not JavaScript or TypeScript' }],
        unplaced: ['src/b.test.ts'],
      },
    });
  });

  it('says nothing of load when it was not asked', async () => {
    const answer = await ask(['coverage', '--root', root, '--format', 'json']);

    expect(JSON.parse(answer.out)).not.toHaveProperty('atLoad');
  });

  it.each(['html', 'badge'])('refuses --format %s, which draws none of it', async (format) => {
    const answer = await ask(['coverage', '--root', root, '--at-load', '--format', format]);

    expect(answer.code).toBe(2);
    expect(answer.err).toContain('draws nothing of what ran at load');
  });
});

describe('the at-load lists', () => {
  const use = (at: number, extra: Partial<LoadUse> = {}): LoadUse => ({ file: 'src/a.ts', line: at, name: 'make', kind: 'new', testFiles: 1, ...extra });

  it('names twenty uses and counts the rest', () => {
    const loads = { uses: Array.from({ length: 23 }, (_, at) => use(at + 1)), setup: [], unread: [], unplaced: [] };

    expect(atLoadLines(loads).filter((line) => line.includes('constructed'))).toHaveLength(20);
    expect(atLoadLines(loads).at(-1)).toBe('  3 more: `--format json`');
    expect(atLoadMarkdown(loads)).toContain('3 more: `--format json`');
  });

  it('lists the setup apart, and names what it could not read', () => {
    const loads = { uses: [], setup: [use(3)], unread: [{ file: 'src/b.ts', why: 'it does not parse' }], unplaced: [] };

    expect(atLoadLines(loads)[0]).toBe('run as the setup loads: 1 in 1 file');
    expect(atLoadLines(loads).at(-1)).toBe('not read, so what they run as they load is not known: src/b.ts (it does not parse)');
    expect(atLoadMarkdown(loads)).toEqual([
      '', '<details><summary>What modules ran as they loaded</summary>', '',
      '**run as the setup loads**: 1 in 1 file', '', '| At | Test files |  | Name | From |', '|---|--:|---|---|---|',
      '| `src/a.ts:3` | 1 | constructed | `make` |  |', '',
      'not read, so what they run as they load is not known: src/b.ts (it does not parse)', '', '</details>',
    ]);
  });

  it('keeps a name that holds a backtick or a bar in its own cell', () => {
    const use: LoadUse = { file: 'src/a.ts', line: 1, kind: 'call', name: 'on[`a|b`]', from: './on', testFiles: 2 };
    expect(atLoadMarkdown({ uses: [use], unread: [], unplaced: [] })).toContain('| `src/a.ts:1` | 2 | called | ``on[`a\\|b`]`` | `./on` |');
  });

  it('names the files whose imports it could not walk', () => {
    const loads = { uses: [use(1)], setup: [], unread: [], unplaced: ['a.test.ts', 'b.test.ts', 'c.test.ts', 'd.test.ts'] };

    expect(atLoadLines(loads).at(-1)).toBe('not in the source tree, so what only they import may stand with the setup: a.test.ts, b.test.ts, c.test.ts and 1 more');
  });

  it('says that the setup is not told apart when the imports were not walked', () => {
    const loads = { uses: [use(1)], unread: [], unplaced: [] };

    expect(atLoadLines(loads)[0]).toBe('run as a module loads: 1 in 1 file');
    expect(atLoadLines(loads).at(-1)).toBe('what only the setup loaded is not told apart: no source tree that holds a setup file was read');
  });

  it('says so when nothing ran', () => {
    const nothing = 'no recorded module called, constructed or extended anything of the project or its packages as it loaded';
    const loads = { uses: [], setup: [], unread: [], unplaced: [] };

    expect(atLoadLines(loads)).toEqual([nothing]);
    expect(atLoadMarkdown(loads)).toContain(nothing);
    expect(atLoadMarkdown({ ...loads, unread: [{ file: 'src/b.ts', why: 'it does not parse' }] })).toEqual([
      '', nothing, '', 'not read, so what they run as they load is not known: src/b.ts (it does not parse)',
    ]);
  });
});
