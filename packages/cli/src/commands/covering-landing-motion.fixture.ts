import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { encodeExecutionIndex, type ExecutionBlock, type ExecutionIndex } from '@variance-authority/sense/execution';
import { landCases } from '@variance-authority/sense/landing';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import type { CoveringMotion } from './covering-motion.js';

export const DISCOUNTS = { id: 'total.test.ts > discounts', file: 'total.test.ts', name: 'discounts', stopped: false };

export const REFUNDS = { id: 'total.test.ts > refunds', file: 'total.test.ts', name: 'refunds', stopped: false };

export function block(name: string, startLine: number, tests: readonly number[]): ExecutionBlock {
  return {
    kind: 'function', name, path: 'entry', startLine, endLine: startLine + 4, source: true,
    crossings: tests.map((test) => ({ test, distance: 0 })),
  };
}

/** A directory outside any checkout, so an index written there is never part of a diff. */
export async function records(): Promise<string> {
  return mkdtemp(join(tmpdir(), 'variance-covering-motion-'));
}

/**
 * A record at `file` holding `now` as its case index, with the before layer
 * and the last run's name when given, the way a run keeps them. It holds no
 * coverage of its own: the question here reads only its cases.
 */
export async function keep(file: string, now: ExecutionIndex, layers: { readonly before?: ExecutionIndex; readonly last?: object } = {}): Promise<void> {
  await writeTestCoverage(file, { version: 3, instrumentation: 'fixture-instrumentation', tests: [], modules: [] }, {
    index: encodeExecutionIndex(now),
    ...(layers.before === undefined ? {} : { before: encodeExecutionIndex(layers.before) }),
    ...(layers.last === undefined ? {} : { last: Buffer.from(JSON.stringify(layers.last)) }),
  });
}

export const git = (at: string, args: readonly string[]): string =>
  execFileSync('git', args, { cwd: at, stdio: 'pipe', encoding: 'utf8' }).trim();

/** A checkout with `main` at `first`, and the change on a branch of its own. */
export async function checkout(): Promise<{ root: string; first: string }> {
  const root = await mkdtemp(join(tmpdir(), 'variance-covering-against-'));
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
  return { root, first: git(root, ['rev-parse', 'HEAD']) };
}

export const RUNS = {
  whole: { entered: { discounts: ['applyDiscount'], refunds: ['refund'] }, finished: true },
  part: { entered: { discounts: ['applyDiscount'] }, finished: false },
  partBoth: { entered: { discounts: ['applyDiscount', 'refund'] }, finished: false },
  partStopped: { entered: { discounts: [] }, finished: false },
  shorter: { entered: { discounts: [] }, finished: true },
} as const;
export const text = (edits: Readonly<Record<string, number>>) => ['applyDiscount', 'refund']
  .map((name) => `export function ${name}(price: number) {\n  const by = 1;\n  const kept = price;\n  return kept - by${' - 0'.repeat(edits[name] ?? 0)};\n}\n`).join('\n');

/** `applyDiscount` and `refund` as each case a run ran entered them. */
export function enteredIn(cases: { readonly discounts: readonly string[]; readonly refunds?: readonly string[] }): ExecutionIndex {
  const ran = [{ test: DISCOUNTS, regions: cases.discounts }, ...(cases.refunds === undefined ? [] : [{ test: REFUNDS, regions: cases.refunds }])];
  const by = (region: string) => ran.flatMap(({ regions }, at) => (regions.includes(region) ? [at] : []));
  return { tests: ran.map(({ test }) => test), modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', 1, by('applyDiscount')), block('refund', 7, by('refund'))] }] };
}

/** What one run of `total.test.ts` over `over`, recorded as `ran`, leaves of the record `previous`. */
export async function land(
  root: string,
  previous: Awaited<ReturnType<typeof landCases>>['sections'],
  { ran, finished }: { readonly ran: ExecutionIndex; readonly finished: boolean },
  commit: string,
  over: string,
  before?: { readonly text: string; readonly commit: string },
) {
  const dir = await records();
  const path = join(dir, 'run.bin');
  await keep(path, ran, { last: { commit, at: '2026-09-25T00:00:00.000Z', files: [DISCOUNTS.file], cases: ran.tests.map((test) => test.id) } });
  const execution = join(dir, 'coverage.bin');
  const { sections } = await landCases(execution, previous, root, {
    path,
    coverage: { commit, tests: [{ file: DISCOUNTS.file, complete: finished }], modules: [{ file: 'src/total.ts', sourceDigest: digestString(over) }] },
  }, before === undefined ? undefined : new Map([['src/total.ts', digestString(before.text)]]), before?.commit);
  await writeTestCoverage(execution, { version: 3, instrumentation: 'fixture-instrumentation', commit, tests: [], modules: [] }, sections);
  return { execution, sections };
}

export const runOf = (run: keyof typeof RUNS) => ({ ran: enteredIn(RUNS[run].entered), finished: RUNS[run].finished });

export const said = (motion: CoveringMotion) => ({
  lost: motion.moved?.regions.map((region) => `${region.name} ${region.motion}`),
  left: motion.moved?.testFiles.flatMap((test) => test.left.map((region) => region.name)),
  unmeasured: motion.moved?.unmeasured?.map((region) => region.name),
});
