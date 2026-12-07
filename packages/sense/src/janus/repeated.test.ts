import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { appendFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sourceCut } from '../test-selection/coverage-rows.js';
import caseBreaks from '../test-selection/case-breaks.cjs';
import { EXTREME } from './extreme-policy.js';
import { repeatedRun, type RepeatRun } from './repeated.js';

// How `watch` answers here: as written, by throwing, or with a watcher that only errs.
const watching = vi.hoisted(() => ({ as: 'written' as 'written' | 'throws' | 'errs' }));
vi.mock('node:fs', async (actual) => {
  const fs = await actual<typeof import('node:fs')>();
  return {
    ...fs,
    watch: (...args: Parameters<typeof fs.watch>) => {
      if (watching.as === 'written') return fs.watch(...args);
      if (watching.as === 'throws') throw new Error('no watcher here');
      const erring = Object.assign(new EventEmitter(), { close: () => undefined });
      setImmediate(() => erring.emit('error', new Error('the watcher failed')));
      return erring;
    },
  };
});

const SOURCE = ['export function one() {', '  return 1;', '}', 'export function two() {', '  return 2;', '}', ''].join('\n');

let root: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'variance-repeated-')));
  await writeFile(join(root, 'a.test.ts'), '');
});

afterEach(async () => {
  watching.as = 'written';
  await rm(root, { recursive: true, force: true });
});

/** A break of each function of the file, the first entered by the case `one`, the second by `two`. */
function breaks() {
  const functions = (sourceCut(SOURCE, 'src.js', 'presence')?.blocks ?? []).filter(({ kind }) => kind === 'function');
  return functions.map((span, at) => ({ path: join(root, 'src.js'), source: SOURCE, span, operator: 'returnsNothing' as const, tests: [at === 0 ? 'one' : 'two'] }));
}

/** A runner that counts its runs and, as a seam would, says it planned `planned` cases. */
function runner(planned: number | undefined): { run: RepeatRun; runs: () => number } {
  let runs = 0;
  const run: RepeatRun = async (_files, _deadline, { env }) => {
    runs += 1;
    if (planned !== undefined) {
      const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
      appendFileSync(join(out, `${runs}.jsonl`), `${JSON.stringify({ planned })}\n`);
    }
    return { served: { late: false, unread: [] } };
  };
  return { run, runs: () => runs };
}

describe('repeatedRun', () => {
  it('starts the rest of the split once the first run says what it planned, nothing included, since the cases it declined may not be the others\' kind', async () => {
    for (const planned of [1, 0]) {
      const { run, runs } = runner(planned);
      const repeating = repeatedRun(run, join(root, `scratch-${planned}`), root, 'a.test.ts', breaks(), EXTREME, 4);

      expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
      expect(runs()).toBe(2);
    }
  });

  it('runs once when the runner says nothing, and leaves every break to a run of its own', async () => {
    const { run, runs } = runner(undefined);
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 4);

    expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
    expect(runs()).toBe(1);
  });

  it('starts the rest of the split once the first run ends when no watcher can be had, or the one it has fails, and judges as with one', async () => {
    for (const as of ['throws', 'errs'] as const) {
      watching.as = as;
      const { run, runs } = runner(1);
      const repeating = repeatedRun(run, join(root, `scratch-${as}`), root, 'a.test.ts', breaks(), EXTREME, 4);

      expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
      expect(runs()).toBe(2);
    }
  });

  it('stops a run the split starts after the quiet deadline is set once it goes quiet, and settles once every run has ended', async () => {
    let runs = 0;
    let stoppedQuiet = false;
    const run: RepeatRun = async (_files, _deadline, { env, signal }) => {
      runs += 1;
      const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
      appendFileSync(join(out, `${runs}.jsonl`), `${JSON.stringify({ planned: 1 })}\n`);
      // The first run ends; the second ends only once it is stopped.
      if (runs > 1) await new Promise((stopped) => signal.addEventListener('abort', stopped, { once: true }));
      stoppedQuiet ||= runs > 1;
      return { served: { late: false, unread: [] } };
    };
    const repeating = repeatedRun(run, join(root, 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 4);
    repeating.idle(50);

    expect(await repeating.judged(new Set(['one', 'two']))).toEqual([undefined, undefined]);
    expect([runs, stoppedQuiet]).toEqual([2, true]);
    await expect(repeating.stop()).resolves.toBeUndefined();
  });

  it('fails as its run failed, when its scratch cannot be made and when the runner throws, and reads nothing from a file of lines it cannot read', async () => {
    const failing: RepeatRun = async () => {
      throw new Error('the runner failed');
    };
    const unread: RepeatRun = async (_files, _deadline, { env }) => {
      const { out } = JSON.parse(await readFile(env[caseBreaks.PLAN_VARIABLE]!, 'utf8')) as { out: string };
      await mkdir(join(out, 'cut.jsonl'));
      // Long enough for the watcher to read the lines while the run goes.
      await new Promise((settle) => setTimeout(settle, 200));
      return { served: { late: false, unread: [] } };
    };
    await writeFile(join(root, 'file'), '');

    const unmade = repeatedRun(failing, join(root, 'file', 'scratch'), root, 'a.test.ts', breaks(), EXTREME, 4);
    await expect(unmade.judged(new Set(['one']))).rejects.toThrow(/ENOTDIR/);
    await expect(unmade.stop()).resolves.toBeUndefined();
    await expect(repeatedRun(failing, join(root, 'thrown'), root, 'a.test.ts', breaks(), EXTREME, 4).judged(new Set(['one']))).rejects.toThrow('the runner failed');
    expect(await repeatedRun(unread, join(root, 'unread'), root, 'a.test.ts', breaks(), EXTREME, 4).judged(new Set(['one']))).toEqual([undefined, undefined]);
  });
});
