import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { publishLine } from '@variance-authority/core/share';
import { encodeExecutionIndex, type ExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import '../bin.fixture.js';
import { main } from '../bin.js';
import type { Config } from '../config.js';
import { frame, suiteEntry } from '../share-entries.js';
import { lineCellOf } from '../share-lines.js';
import { coverage, type Coverage } from './coverage.js';
import { BEFORE, DISCOUNTS, cloneOf, git } from './mainline-fixture.js';

/**
 * Two suites given to one share, whose mainline published each at a commit of
 * its own. The change since edits prose no suite loads; the one sentence that
 * says so names one commit it was diffed from, and two bases name two.
 */

let home: string;
let clone: string;
let first: string;
let second: string;
const cwd = process.cwd();

const CASES: ExecutionIndex = {
  tests: [DISCOUNTS],
  modules: [{
    file: 'src/total.ts',
    blocks: [{ kind: 'function', name: 'applyDiscount', path: 'applyDiscount', startLine: 1, endLine: 3, source: true, crossings: [{ test: 0, distance: 0 }] }],
  }],
};

const share = () => ({ kind: 'directory', root: join(home, 'share'), mainlines: ['main'] }) as const;

/** The record a run of `suite` makes in `dir`, at `commit` when it names one. */
async function recorded(dir: string, suite: string, commit?: string): Promise<string> {
  const record = testCoverageFile(dir, { suite });
  await mkdir(dirname(record), { recursive: true });
  await writeTestCoverage(record, {
    version: 3,
    instrumentation: 'fixture',
    ...(commit === undefined ? {} : { commit }),
    tests: [{ file: DISCOUNTS.file, complete: true, preconditions: [] }],
    modules: [{
      file: 'src/total.ts',
      sourceDigest: digestString(BEFORE),
      instrumented: true,
      blocks: [{
        ordinal: 0, kind: 'function', digest: digestString('applyDiscount'), name: 'applyDiscount', path: 'applyDiscount',
        startLine: 1, endLine: 3, source: true, testFiles: [DISCOUNTS.file],
      }],
    }],
  }, {
    index: encodeExecutionIndex(CASES),
    ...(commit === undefined ? {} : { last: Buffer.from(JSON.stringify({ commit, at: '2026-09-26T00:00:00.000Z', files: [DISCOUNTS.file], cases: [DISCOUNTS.id] })) }),
  });
  return record;
}

/** `suite`'s record in `dir`, published to the mainline at `commit`. */
async function published(dir: string, suite: string, commit: string): Promise<void> {
  const cell = await lineCellOf({ share: share() } as unknown as Config);
  if (cell === undefined || !('load' in cell)) throw new Error(`the share in ${home} is not a line cell: ${JSON.stringify(cell)}`);
  const bytes = frame([['coverage.bin', await readFile(await recorded(dir, suite, commit))]]);
  const done = await publishLine(cell, { kind: 'mainline', name: 'main' }, [{ name: suiteEntry(suite), commit, bytes }], {
    descends: async () => undefined,
    image: async (digest) => { throw new Error(`no image ${digest}`); },
  });
  if (!('written' in done) || !done.written.includes(suiteEntry(suite))) {
    throw new Error(`${suite} was to reach mainline main, and the share answered ${JSON.stringify(done)}`);
  }
}

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

beforeAll(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-coverage-two-bases-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
  const origin = join(home, 'origin.git');
  const ci = join(home, 'ci');
  await git(home, 'init', '--quiet', '--bare', '--initial-branch', 'main', origin);
  await git(home, 'init', '--quiet', '--initial-branch', 'main', ci);
  await git(ci, 'config', 'user.email', 'fixture@example.test');
  await git(ci, 'config', 'user.name', 'Fixture');
  await mkdir(join(ci, 'src'));
  await mkdir(join(ci, 'test'));
  await writeFile(join(ci, 'src/total.ts'), BEFORE);
  await writeFile(join(ci, DISCOUNTS.file), "it('discounts', () => {});\n");
  await writeFile(join(ci, 'README.md'), '# total\n');
  await writeFile(join(ci, 'variance.config.json'), JSON.stringify({
    suites: { unit: { kind: 'unit', carry: 'share' }, e2e: { kind: 'e2e', carry: 'share' } },
    share: share(),
  }));
  await git(ci, 'add', '-A');
  await git(ci, 'commit', '--quiet', '-m', 'first');
  first = await git(ci, 'rev-parse', 'HEAD');
  await published(ci, 'unit', first);
  await writeFile(join(ci, 'README.md'), '# total\n\nDiscounts.\n');
  await git(ci, 'commit', '--quiet', '-am', 'second');
  second = await git(ci, 'rev-parse', 'HEAD');
  await published(ci, 'e2e', second);
  await git(ci, 'remote', 'add', 'origin', origin);
  await git(ci, 'push', '--quiet', 'origin', 'main');

  clone = await cloneOf(home, origin);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
  await recorded(clone, 'unit');
  await recorded(clone, 'e2e');
  await writeFile(join(clone, 'README.md'), '# total\n\nDiscounts, once.\n');
  // The pipeline step that publishes the source index before `coverage`, which under CI never builds one.
  process.chdir(clone);
  const indexed = await ask(['index']);
  if (indexed.code !== 0) throw new Error(`variance index failed in ${clone}: ${indexed.err}`);
});

afterAll(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

describe('coverage of a change no suite loads, against bases published at two commits', () => {
  it('prints the whole count, since no one commit says what changed since every base', async () => {
    const answer = await ask(['coverage', '--root', clone, '--format', 'json']);

    expect(answer.code).toBe(0);
    const said = JSON.parse(answer.out) as Coverage;
    expect(Object.fromEntries(said.suites.map((suite) => [suite.suite, suite.base?.commit]))).toEqual({ unit: first, e2e: second });
    expect(said.suites.map((suite) => suite.base?.change.lost)).toEqual([0, 0]);
    expect(said.unloadedChange).toBeUndefined();
  });
});

describe('coverage in a checkout with no record', () => {
  it('names the fetch for the requested shared suite, whose record then answers', async () => {
    const coldHome = join(home, 'cold');
    await mkdir(coldHome);
    const cold = await cloneOf(coldHome, join(home, 'origin.git'));
    const settings = join(cold, 'variance.config.json');
    const suites = {
      unit: { kind: 'unit', carry: 'share' },
      e2e: { kind: 'e2e', carry: 'share' },
      local: { kind: 'e2e' },
    };
    const commands = (output: string) => output.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('variance share '));
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(coldHome, 'cache'));
    // A pull request's event would choose its base as the mainline.
    vi.stubEnv('GITHUB_EVENT_PATH', undefined);
    try {
      for (const [label, unconfigured] of [
        ['missing', { suites }], ['invalid', { suites, share: { kind: 'bogus' } }],
        // A share that lists no mainline, in a clone whose remote names no HEAD: configured, yet no mainline to fetch.
        ['no mainline', { suites, share: { kind: share().kind, root: share().root } }],
      ] as const) {
        const fixture = join(coldHome, label);
        await mkdir(fixture);
        const checkout = await cloneOf(fixture, join(home, 'origin.git'));
        if (label === 'no mainline') await git(checkout, 'remote', 'set-head', 'origin', '--delete');
        await writeFile(join(checkout, 'variance.config.json'), JSON.stringify(unconfigured));
        const none = await ask(['coverage', '--root', checkout, '--suite', 'unit', '--format', 'json']);
        expect(none.code).toBe(2);
        expect(JSON.parse(none.out)).toEqual({ refused: 'unrecorded' });
        expect(none.err).not.toContain('variance share --suite');

        const covering = await ask(['covering', '--root', checkout, '--file', 'src/total.ts', '--suite', 'unit', '--format', 'json']);
        expect(covering.code).toBe(2);
        expect(JSON.parse(covering.out)).toMatchObject({ refused: 'unrecorded', gap: { next: [] } });
        expect(covering.err).not.toContain('variance share --suite');
      }
      await writeFile(settings, JSON.stringify({ suites, share: share() }));

      const oldRecord = testCoverageFile(cold, { suite: 'unit' });
      await mkdir(dirname(oldRecord), { recursive: true });
      await writeTestCoverage(oldRecord, { version: 3, instrumentation: 'fixture', tests: [], modules: [] }, {});
      const old = await ask(['coverage', '--root', cold, '--suite', 'unit']);
      expect(old.code).toBe(2);
      expect(old.err).not.toContain('variance share --suite');
      await rm(oldRecord);

      const elsewhere = await ask(['coverage', '--root', cold, '--suite', 'unit']);
      expect(elsewhere.code).toBe(2);
      expect(elsewhere.err).toContain(`from \`${cold}\``);
      expect(commands(elsewhere.err)).toEqual(['variance share --suite unit']);
      const usedByReview = await coverage({ command: 'coverage', root: cold, suite: 'unit', format: 'json' }, undefined)
        .catch((error: unknown) => error);
      expect(usedByReview).toMatchObject({ kind: 'unrecorded' });
      expect((usedByReview as Error).message).not.toContain('Run the fetch commands');

      process.chdir(cold);
      const all = await ask(['coverage', '--packages', '--format', 'json']);
      expect(all.code).toBe(2);
      expect(JSON.parse(all.out)).toEqual({ refused: 'unrecorded' });
      expect(commands(all.err).sort()).toEqual(['variance share --suite e2e', 'variance share --suite unit']);

      const shared = await ask(['coverage', '--suite', 'unit']);
      expect(shared.code).toBe(2);
      const printed = commands(shared.err);
      expect(printed).toEqual(['variance share --suite unit']);

      const local = await ask(['coverage', '--suite', 'local']);
      expect(local.code).toBe(2);
      expect(commands(local.err)).toEqual([]);

      expect((await ask(printed[0]!.split(' ').slice(1))).code).toBe(0);
      const answer = await ask(['coverage', '--packages', '--format', 'json']);
      expect(answer.code).toBe(0);
      const said = JSON.parse(answer.out) as Coverage;
      expect(said.suites).toEqual(expect.arrayContaining([
        expect.objectContaining({ suite: 'unit', recorded: first }),
        { suite: 'e2e', kind: 'e2e' },
        { suite: 'local', kind: 'e2e' },
      ]));
    } finally {
      process.chdir(clone);
      vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
    }
  });
});
