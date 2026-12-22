import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as selection from '@variance-authority/sense/execution';
import { caseSectionsAt, withCaseSections } from '@variance-authority/sense/cases';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import {
  encodeAsSetExecutionIndex,
  type ExecutionBlock,
  type ExecutionIndex,
} from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { readFlags } from '../args.js';
import { parseCoveringArgs, type ParsedCovering } from '../covering-args.js';
import { parseReviewArgs } from '../review-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering, type Covering } from './covering.js';
import { coveringAnswer } from './covering-suites.js';
import { formatCovering } from './covering-text.js';
import { indexOutput } from './index-command.js';
import { DISCOUNTS as REVIEWED, block as reviewBlock, changed } from './review-fixture.js';
import { formatReview } from './review-text.js';
import { review } from './review.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));
// Stood in for to count the whole decodes motion asks for; every answer is the real one.
vi.mock('@variance-authority/sense/execution', async (original) => {
  const actual = await original<typeof selection>();
  return { ...actual, decodeExecutionIndex: vi.fn(actual.decodeExecutionIndex) };
});

// Motion over records in the set spelling a recorder writes, which the addon reads.

const DISCOUNTS = { id: 'total.test.ts > discounts', file: 'total.test.ts', name: 'discounts', stopped: false };
const CHECKS_OUT = { id: 'flow.test.tsx > checks out', file: 'flow.test.tsx', name: 'checks out', stopped: false };

function block(name: string, startLine: number, tests: readonly number[]): ExecutionBlock {
  return {
    kind: 'function', name, path: 'entry', startLine, endLine: startLine + 4, source: true,
    crossings: tests.map((test) => ({ test, distance: 0 })),
  };
}

/** `src/total.ts` with `applyDiscount` and `round`, and `src/other.ts` with `format`, each called by the cases named. */
function index(apply: readonly number[], round: readonly number[], other: readonly number[]): ExecutionIndex {
  return {
    tests: [DISCOUNTS, CHECKS_OUT],
    modules: [
      { file: 'src/other.ts', blocks: [block('format', 1, other)] },
      { file: 'src/total.ts', blocks: [block('applyDiscount', 10, apply), block('round', 30, round)] },
    ],
  };
}

const git = (at: string, args: readonly string[]): string =>
  execFileSync('git', args, { cwd: at, stdio: 'pipe', encoding: 'utf8' }).trim();

/** A checkout with `main` at `first`, its change on a branch, the test edited and no source file touched. */
async function checkout(): Promise<{ root: string; first: string }> {
  const root = await mkdtemp(join(tmpdir(), 'variance-motion-sets-'));
  await mkdir(join(root, 'src'), { recursive: true });
  git(root, ['init', '--quiet', '--initial-branch', 'main']);
  git(root, ['config', 'user.email', 'fixture@example.test']);
  git(root, ['config', 'user.name', 'Fixture']);
  await writeFile(join(root, 'src/total.ts'), 'export const total = 1;\n');
  await writeFile(join(root, 'src/other.ts'), 'export const other = 1;\n');
  await writeFile(join(root, 'total.test.ts'), 'it("discounts", () => {});\n');
  git(root, ['add', '-A']);
  git(root, ['commit', '--quiet', '-m', 'first']);
  process.chdir(root);
  const first = git(root, ['rev-parse', 'HEAD']);
  git(root, ['checkout', '--quiet', '-b', 'change']);
  await writeFile(join(root, 'total.test.ts'), 'it("discounts", () => { /* no round */ });\n');
  return { root, first };
}

/** A record at `file` holding `now` as its case index in the set spelling, with the before layer and the last run when given. */
async function keep(file: string, now: ExecutionIndex, layers: { readonly before?: ExecutionIndex; readonly last?: object } = {}): Promise<void> {
  await writeTestCoverage(file, { version: 3, instrumentation: 'fixture-instrumentation', tests: [], modules: [] }, {
    index: encodeAsSetExecutionIndex(now),
    ...(layers.before === undefined ? {} : { before: encodeAsSetExecutionIndex(layers.before) }),
    ...(layers.last === undefined ? {} : { last: Buffer.from(JSON.stringify(layers.last)) }),
  });
}

async function records(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'variance-motion-sets-records-'));
}

function coveringParse(argv: readonly string[]): ParsedCovering {
  return parseCoveringArgs(readFlags(argv, 'covering', flagsFor('covering'), synopsisFor('covering')));
}

function reviewParse(argv: readonly string[]) {
  return parseReviewArgs(readFlags(argv, 'review', flagsFor('review'), synopsisFor('review')));
}

const decodes = () => vi.mocked(selection.decodeExecutionIndex).mock.calls.length;

const cwd = process.cwd();
afterEach(() => {
  process.chdir(cwd);
  vi.clearAllMocks();
});

/** `covering --file --cases last`: the last run stopped calling `round`, and `src/other.ts` moved nothing. */
async function lastRun() {
  const { first } = await checkout();
  const execution = join(await records(), 'coverage.bin');
  await keep(execution, index([0, 1], [], [1]), {
    last: { commit: first, before: first, at: '2026-09-25T00:00:00.000Z', files: ['total.test.ts'], cases: [DISCOUNTS.id] },
    before: { tests: [DISCOUNTS], modules: [
      { file: 'src/other.ts', blocks: [block('format', 1, [0])] },
      { file: 'src/total.ts', blocks: [block('applyDiscount', 10, [0]), block('round', 30, [0])] },
    ] },
  });
  return { first, ask: () => covering(coveringParse(['--file', 'src/total.ts', '--cases', 'last', '--execution', execution])) };
}

/** `covering --since --against`: the test stopped calling `round`, in a source file the change never touched. */
async function againstBase() {
  const { first } = await checkout();
  const dir = await records();
  const against = join(dir, 'base.bin');
  await keep(against, index([0], [0], [1]), { last: { commit: first, at: '2026-09-25T00:00:00.000Z', files: [], cases: [] } });
  const execution = join(dir, 'coverage.bin');
  await keep(execution, index([0], [], [1]));
  await indexOutput({ cwd: process.cwd() });
  return { first, against, ask: async () => await coveringAnswer(coveringParse(['--since', 'main', '--against', against, '--execution', execution])) as Covering };
}

const OTHER = 'export function format(): string {\n  return "";\n}\n';
const FORMATTED = {
  tests: [REVIEWED],
  modules: [
    { file: 'src/other.ts', blocks: [reviewBlock('format', 1, 3, [0])] },
    { file: 'src/total.ts', blocks: [reviewBlock('applyDiscount', 1, 3, [0])] },
  ],
};

/** The review fixture, whose run no longer calls `format` in `src/other.ts`, which the change never touched. */
async function reviewed() {
  const fixture = await changed({ others: { 'src/other.ts': [OTHER, OTHER] } });
  const record = testCoverageFile(fixture.root);
  const now = selection.decodeExecutionIndex(caseSectionsAt(record).index!);
  await rewrite(record, { ...now, modules: [{ file: 'src/other.ts', blocks: [reviewBlock('format', 1, 3, [])] }, ...now.modules] });
  return { ...fixture, record };
}

/** `review --against`: the base's case still called `format`. */
async function reviewAgainst() {
  const { root, first, against } = await reviewed();
  await rewrite(against, FORMATTED);
  return { ask: (motion = true) => review(reviewParse(['--since', first, '--against', against, '--root', root]), { motion }) };
}

/** `review` of the runs at this commit: the layer they retired still called `format`. */
async function reviewRuns() {
  const { root, first, record } = await reviewed();
  const change = 'c'.repeat(40);
  await writeFile(record, withCaseSections(await readFile(record), {
    index: caseSectionsAt(record).index!,
    before: encodeAsSetExecutionIndex(FORMATTED),
    last: Buffer.from(JSON.stringify({ commit: change, before: first, at: '2026-09-26T00:00:00.000Z', files: ['test/total.test.ts'], cases: [] })),
  }));
  await writeFile(commitRunsFile(record), JSON.stringify({
    commit: change, first: '2026-09-26T00:00:00.000Z', latest: '2026-09-26T00:00:00.000Z', runs: 1, files: ['test/total.test.ts'],
  }));
  return { ask: (motion = true) => review(reviewParse(['--since', first, '--root', root]), { motion }) };
}

describe('case motion over records the addon reads', () => {
  it('compares the last run with the cases it retired, in the module asked about', async () => {
    const { first, ask } = await lastRun();

    const answer = await ask();

    expect(answer.motion?.moved?.regions.map((region) => [region.file, region.name, region.motion])).toEqual([['src/total.ts', 'round', 'lost']]);
    expect(answer.motion?.moved?.unread).toEqual([]);
    const text = formatCovering(answer, 'text', Date.now());
    expect(text).toContain(`Against the run before it at ${first.slice(0, 12)}: 1 lost.`);
    expect(text).toContain('  lost     src/total.ts 30-34 function round — was total.test.ts > discounts');
    expect(text).toContain('total.test.ts no longer enters round in src/total.ts (1 region).');
  });

  it('names a region a test stopped calling in a file the change never touched, against `--against`', async () => {
    const { first, against, ask } = await againstBase();

    const answer = await ask();

    expect(answer.motion?.base).toMatchObject({ at: first, mergeBase: first, leftOut: [] });
    expect(answer.motion?.moved?.counts).toEqual({ lost: 1, hidden: 0, thinned: 0, gained: 0 });
    expect(answer.motion?.moved?.unread).toEqual([]);
    const text = formatCovering(answer, 'text', Date.now());
    expect(text).toContain(`Against ${against} at ${first.slice(0, 12)}: 1 lost.`);
    expect(text).toContain('  lost     src/total.ts 30-34 function round — was total.test.ts > discounts');
  });

  it('reads no motion when the layer the last run retired is the record\'s own cases, under `--since`', async () => {
    const { root, first } = await checkout();
    await writeFile(join(root, 'src/total.ts'), 'export const total = 2;\n');
    const execution = join(await records(), 'coverage.bin');
    const same = index([0], [0], [1]);
    await keep(execution, same, {
      last: { commit: first, before: first, at: '2026-09-25T00:00:00.000Z', files: ['total.test.ts'], cases: [DISCOUNTS.id] },
      before: same,
    });

    const answer = await coveringAnswer(coveringParse(['--since', 'main', '--cases', 'last', '--execution', execution])) as Covering;

    expect(answer.motion?.moved?.regions).toEqual([]);
    expect(answer.motion?.moved?.unread).toEqual([]);
    expect(formatCovering(answer, 'text', Date.now())).toContain(`Against the run before it at ${first.slice(0, 12)}, no region moved.`);
  });

  it('names a region a test stopped calling in a file the change never touched, in a review against `--against`', async () => {
    const answer = await (await reviewAgainst()).ask();

    expect(answer.motion?.moved?.regions.map((region) => [region.file, region.name, region.motion])).toEqual([['src/other.ts', 'format', 'lost']]);
    expect(answer.motion?.moved?.testFiles).toEqual([{ file: 'test/total.test.ts', entered: [], left: [{ file: 'src/other.ts', kind: 'function', name: 'format', startLine: 1, endLine: 3 }] }]);
    expect(formatReview(answer, 'text')).toContain('test/total.test.ts no longer enters format in src/other.ts (1 region).');
  });

  it('compares the layer the runs at this commit retired, in a review', async () => {
    const answer = await (await reviewRuns()).ask();

    expect(answer.motion?.base).toMatchObject({ kind: 'before' });
    expect(answer.motion?.moved?.regions.map((region) => [region.file, region.name, region.motion])).toEqual([['src/other.ts', 'format', 'lost']]);
    expect(answer.motion?.unwritten).toEqual([]);
  });
});

describe('what case motion reads of the records it compares', () => {
  it('decodes no case index whole for `covering --cases last`', async () => {
    const { ask } = await lastRun();
    vi.clearAllMocks();

    await ask();

    expect(decodes()).toBe(0);
  });

  it('decodes no case index whole for `covering --since --against`', async () => {
    const { ask } = await againstBase();
    vi.clearAllMocks();

    await ask();

    expect(decodes()).toBe(0);
  });

  it('decodes no case index whole for `review --against` beyond what the review reads without motion', async () => {
    const { ask } = await reviewAgainst();
    vi.clearAllMocks();
    await ask(false);
    const without = decodes();
    vi.clearAllMocks();

    await ask();

    expect(decodes()).toBe(without);
  });

  it('decodes no case index whole for a review of the runs at this commit beyond what the review reads without motion', async () => {
    const { ask } = await reviewRuns();
    vi.clearAllMocks();
    await ask(false);
    const without = decodes();
    vi.clearAllMocks();

    await ask();

    expect(decodes()).toBe(without);
  });
});

/** The record at `file` with `index` as its case index in the set spelling, every other section kept. */
async function rewrite(file: string, index: ExecutionIndex): Promise<void> {
  const { before, last } = caseSectionsAt(file);
  await writeFile(file, withCaseSections(await readFile(file), {
    index: encodeAsSetExecutionIndex(index),
    ...(before === undefined ? {} : { before }),
    ...(last === undefined ? {} : { last }),
  }));
}
