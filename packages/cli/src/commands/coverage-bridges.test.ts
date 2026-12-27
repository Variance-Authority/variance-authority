import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { withCaseSections } from '@variance-authority/sense/cases';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import type { Bridge, Bridges } from '@variance-authority/sense/coverage-count';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { landCases } from '@variance-authority/sense/landing';
import { mainlineReadRoot, writeFetchedMainline } from '@variance-authority/sense/mainline';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { bridgesLines, bridgesMarkdown } from './coverage-bridges-text.js';

/**
 * What a checkout holds: each file's import lines, then its functions, three
 * lines each, with the call it makes. `a` and `b` each call a name through
 * `barrel.ts` and a function of `middle.ts`, which calls on into `p` and `q`.
 */
const SOURCES: Readonly<Record<string, { head: readonly string[]; functions: Readonly<Record<string, readonly [body: string, cases: readonly number[]]>> }>> = {
  'src/a.ts': { head: ["import { x } from './barrel';", "import { first } from './middle';"], functions: { a: ['x() + first()', [0]] } },
  'src/b.ts': { head: ["import { y } from './barrel';", "import { second } from './middle';"], functions: { b: ['y() + second()', [1]] } },
  'src/barrel.ts': { head: ["export { x } from './x';", "export { y } from './y';"], functions: {} },
  'src/middle.ts': { head: ["import { p } from './p';", "import { q } from './q';"], functions: { first: ['p()', [0]], second: ['q()', [1]] } },
  'src/p.ts': { head: [], functions: { p: ['1', [0]] } },
  'src/q.ts': { head: [], functions: { q: ['2', [1]] } },
  'src/x.ts': { head: [], functions: { x: ['3', [0]] } },
  'src/y.ts': { head: [], functions: { y: ['4', [1]] } },
};

/** The two cases, `a` and `b`: a case is walked from its body. */
const TESTS = `import { it } from 'vitest';
import { a } from '../src/a';
import { b } from '../src/b';
it('a', () => {
  a();
});
it('b', () => {
  b();
});
`;

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

/** Git in `root`, as nobody in particular. */
const gitIn = (root: string, ...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();

/** The checkout, committed, with `unit` declared, or the `config` given, and nothing recorded. */
async function checkout(config: object = { suites: { unit: { kind: 'unit' } } }): Promise<{ root: string; commit: string }> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'variance-bridges-')));
  await writeFile(join(root, 'variance.config.json'), JSON.stringify(config));
  await mkdir(join(root, 'src'));
  for (const [file, { head, functions }] of Object.entries(SOURCES)) {
    const bodies = Object.entries(functions).flatMap(([name, [body]]) => [`export function ${name}() {`, `  return ${body};`, '}']);
    await writeFile(join(root, file), `${[...head, ...bodies].join('\n')}\n`);
  }
  await mkdir(join(root, 'test'));
  await writeFile(join(root, 'test/all.test.ts'), TESTS);
  gitIn(root, 'init', '--quiet');
  gitIn(root, 'add', '.');
  gitIn(root, 'commit', '--quiet', '-m', 'fixture');
  return { root, commit: gitIn(root, 'rev-parse', 'HEAD') };
}

/** Two cases of `unit`, landed the way a run's own shard lands, made at `commit` or at none it names. */
async function record(root: string, commit?: string): Promise<void> {
  const at = testCoverageFile(root, { suite: 'unit' });
  const known = commit === undefined ? {} : { commit };
  await mkdir(dirname(at), { recursive: true });
  const tests = [{ file: 'test/all.test.ts', complete: true, preconditions: [] }];
  await writeTestCoverage(at, { version: 3, instrumentation: 'fixture-instrumentation', ...known, tests, modules: [] });
  const index = encodeExecutionIndex({
    tests: ['a', 'b'].map((name) => ({ id: name, file: 'test/all.test.ts', name })),
    modules: Object.entries(SOURCES).map(([file, { head, functions }]) => ({
      file,
      blocks: Object.entries(functions).map(([name, [, cases]], nth) => ({
        kind: 'function', name, path: name, startLine: head.length + nth * 3 + 1, endLine: head.length + nth * 3 + 3, source: true,
        crossings: cases.map((test) => ({ test, distance: 0 })),
      })),
    })),
  });
  const shard = join(root, '..', `${basename(root)}.bin`);
  await writeFile(shard, withCaseSections(await readFile(at), { index }));
  const { sections } = await landCases(at, {}, root, { path: shard, coverage: { tests, ...known } });
  await writeFile(at, withCaseSections(await readFile(at), sections));
  await rm(shard);
}

/** `record`, kept as a fetch of `mainline` keeps it, and not as the checkout's own. */
async function fetched(root: string, mainline: string, commit: string): Promise<void> {
  await record(root, commit);
  const store = cacheRootFor(root);
  const kept = join(mainlineReadRoot(store, 'unit'), commit, 'coverage.bin');
  await mkdir(dirname(kept), { recursive: true });
  await rename(testCoverageFile(root, { suite: 'unit' }), kept);
  await writeFetchedMainline(store, 'unit', { mainline, commit, fetched: new Date().toISOString() });
}

let cache: string;
let recorded: string;
let unrecorded: string;
let unplaced: string;
let previous: string | undefined;

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-bridges-cache-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  unrecorded = (await checkout()).root;
  unplaced = (await checkout()).root;
  await record(unplaced);
  const made = await checkout();
  recorded = made.root;
  await record(made.root, made.commit);
});

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  for (const made of [cache, recorded, unrecorded, unplaced]) await rm(made, { recursive: true, force: true });
});

describe('coverage --bridges', () => {
  it('prints the files with code of their own and the barrels, each with its sides, pairs and cases', async () => {
    const answer = await ask(['coverage', '--root', recorded, '--bridges']);

    expect([answer.code, answer.err]).toEqual([0, '']);
    expect(answer.out).toMatch(/whose own code was called and called on\n\s+file\s+exports\s+callers.*pairs crossed.*\n\s+src\/middle\.ts\s+2\s+2\s+2\s+2 of 4\s+50\.0%\s+2\n/u);
    expect(answer.out).toMatch(/barrels a called name was imported through\n\s+file\s+callers.*pairs crossed.*\n\s+src\/barrel\.ts\s+2\s+2\s+2 of 4\s+50\.0%\s+2\n/u);
  });

  it('gives every file to a program', async () => {
    const answer = await ask(['coverage', '--root', recorded, '--bridges', '--format', 'json']);

    const counts = { callers: 2, reached: 2, pairs: 2, cases: 2 };
    expect((JSON.parse(answer.out) as { bridges: Bridges }).bridges).toEqual({
      cases: 2, unseen: 0, missed: [],
      own: [{ file: 'src/middle.ts', exports: ['first', 'second'], ...counts }],
      barrels: [{ file: 'src/barrel.ts', ...counts }],
    });
  });

  it('counts nothing it was not asked for', async () => {
    const answer = await ask(['coverage', '--root', recorded, '--format', 'json']);

    expect(JSON.parse(answer.out)).not.toHaveProperty('bridges');
  });

  it('says there is no recording and how to make one, and names no file', async () => {
    const answer = await ask(['coverage', '--root', unrecorded, '--bridges']);

    expect([answer.code, answer.out]).toEqual([2, '']);
    expect(answer.err).toContain('record one run of it: that first run is the record.');
    expect(answer.err).not.toContain('Run the fetch commands');
    expect(answer.err).not.toContain('src/');
  });

  it('leaves the refusal of a count that did not ask for bridges as it was', async () => {
    const answer = await ask(['coverage', '--root', unrecorded]);

    expect([answer.code, answer.out]).toEqual([2, '']);
    expect(answer.err).not.toContain('record one run of it: that first run is the record.');
  });

  it('says why a recording could not be read, not only that nothing was prepared from it', async () => {
    const answer = await ask(['coverage', '--root', unplaced, '--bridges']);

    expect([answer.code, answer.out.split('\n').filter((line) => line.startsWith('bridges: suite unit was not read'))])
      .toEqual([0, ['bridges: suite unit was not read: the recording names no commit']]);
  });

  it('reads the recording the count reads, of the mainline selected here, where another one fetched is nearer', async () => {
    const made = await checkout({
      suites: { unit: { kind: 'unit', carry: 'share' } },
      share: { kind: 'directory', root: join(cache, 'share'), mainlines: ['main'] },
    });
    try {
      gitIn(made.root, 'update-ref', 'refs/remotes/origin/main', made.commit);
      gitIn(made.root, 'commit', '--quiet', '--allow-empty', '-m', 'release');
      await fetched(made.root, 'main', made.commit);
      await fetched(made.root, 'release', gitIn(made.root, 'rev-parse', 'HEAD'));

      const answer = await ask(['coverage', '--root', made.root, '--bridges', '--format', 'json']);

      expect([answer.code, answer.err]).toEqual([0, '']);
      const { bridges, suites } = JSON.parse(answer.out) as { bridges: Bridges; suites: readonly { recorded?: string }[] };
      expect(suites.map((suite) => suite.recorded)).toEqual([made.commit]);
      expect([bridges.missed, bridges.own.map(({ file }) => file)]).toEqual([[], ['src/middle.ts']]);
    } finally {
      await rm(made.root, { recursive: true, force: true });
    }
  });

  it.each(['html', 'badge'])('refuses %s, which draws none, and names the formats that do', async (format) => {
    const answer = await ask(['coverage', '--root', recorded, '--bridges', '--format', format]);

    expect(answer.code).toBe(2);
    expect(answer.err).toContain('pass `--bridges` with `--format text`, `markdown` or `json`');
  });
});

describe('the bridge lists at size', () => {
  const bridge = (file: string): Bridge => ({ file, callers: 3, reached: 2, pairs: 4, cases: 1200 });
  const none: Bridges = { cases: 9, own: [], barrels: [], unseen: 0, missed: [] };

  it('names ten files of a longer list and says how many there are', () => {
    const lines = bridgesLines({ ...none, own: Array.from({ length: 12 }, (_, at) => bridge(`src/f${at}.ts`)) });

    expect(lines[0]).toBe('bridges: files whose own code was called and called on, 10 of 12');
    expect(lines.filter((line) => line.includes('src/f'))).toHaveLength(10);
  });

  it('tells a file that can be split by export from one that exports a single thing, and from one whose exports are unknown', () => {
    const own = [{ ...bridge('src/many.ts'), exports: ['a', 'b', 'c'] }, { ...bridge('src/one.ts'), exports: ['main'] }, bridge('src/unread.ts')];
    const lines = bridgesLines({ ...none, own });

    expect(lines[2]).toMatch(/^ {2}src\/many\.ts\s+3\s+3\s+2\s+4 of 6/u);
    expect(lines[3]).toMatch(/^ {2}src\/one\.ts\s+1\s+3\s+2\s+4 of 6/u);
    expect(lines[4]).toMatch(/^ {2}src\/unread\.ts\s+\?\s+3\s+2\s+4 of 6/u);
    expect(lines[5]).toBe('  exports: a file with two or more can be split between them; a file with one holds everything behind it');
    expect(bridgesMarkdown({ ...none, own })).toContain('| `src/one.ts` | 1 | 3 | 2 | 4 of 6 | 66.7% | 1,200 |');
  });

  it('says that nothing was crossed, and that a file not seen crossed is not proved uncrossed', () => {
    expect(bridgesLines({ ...none, unseen: 3 })).toEqual([
      'bridges: no file was seen called from two files and calling on into two',
      '3 more files import two and are imported by two, and were not seen crossed on both sides, which does not show that no call crosses there',
    ]);
  });

  it('says which suite was not read and why, rather than that nothing was crossed', () => {
    expect(bridgesLines({ ...none, cases: 0, missed: [{ suite: 'unit', reason: 'no journeys' }] })).toEqual(['bridges: suite unit was not read: no journeys']);
  });

  it('prints the same lists for a pull request behind one disclosure', () => {
    const lines = bridgesMarkdown({ ...none, barrels: [bridge('src/index.ts')] });

    expect(lines).toContain('**bridges: barrels a called name was imported through**');
    expect(lines).toContain('| `src/index.ts` | 3 | 2 | 4 of 6 | 66.7% | 1,200 |');
    expect(lines.at(-1)).toBe('</details>');
  });
});
