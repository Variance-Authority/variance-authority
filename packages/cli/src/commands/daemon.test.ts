import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { machine, sorted, type Machine } from './daemon.js';

/** An update takes a second here, and ends as `outcomes` says: true when none is left. */
function kept(outcomes: boolean[] = []): { readonly states: Machine; readonly log: string[]; readonly git: { busy: boolean } } {
  const log: string[] = [];
  const git = { busy: false };
  const states = machine({
    gitBusy: () => git.busy,
    update: () => {
      log.push('update');
      return new Promise((resolve) => setTimeout(() => resolve(outcomes.shift() ?? true), 1_000));
    },
    answered: (question, updated) => log.push(`${question} ${updated ? 'answered' : 'failed'}`),
    now: Date.now,
    after: (ms, then) => {
      const timer = setTimeout(then, ms);
      return () => clearTimeout(timer);
    },
  });
  return { states, log, git };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it.each([
  ['an installed package', ['node_modules/a/index.d.ts'], true, ['node_modules/a/index.d.ts']],
  ['a nested ignore list', ['packages/a/.gitignore'], true, ['packages/a/.gitignore']],
  ['a list of attributes', ['.gitattributes'], true, ['.gitattributes']],
  ['a source file', ['src/a.ts'], false, ['src/a.ts']],
  ["git's folder, a tool's cache and the index's own files", ['.git/index', 'node_modules/.cache/x', 'cache/source-index.bin'], false, []],
])('takes %s as it should', (_, moved, counts, askGit) => {
  expect(sorted(moved, 'cache/')).toEqual({ counts, askGit });
});

it('answers a question at once when nothing moved', () => {
  const { states, log } = kept();
  states.asked('q');
  expect(log).toEqual(['q answered']);
});

it('makes one update of ten thousand changes', async () => {
  const { states, log } = kept();
  for (let change = 0; change < 10_000; change += 1) states.changed();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(log).toEqual(['update']);
});

it('rests nine times as long as the last update took', async () => {
  const { states, log } = kept();
  const write = async (seconds: number): Promise<void> => {
    for (let half = 0; half < seconds * 2; half += 1) {
      states.changed();
      await vi.advanceTimersByTimeAsync(500);
    }
  };
  await write(9);
  expect(log).toEqual(['update']);
  await write(3);
  expect(log).toEqual(['update', 'update']);
  states.stop();
});

it('updates for a question without waiting out the rest or git', async () => {
  const { states, log, git } = kept();
  states.changed();
  await vi.advanceTimersByTimeAsync(2_000);
  git.busy = true;
  states.changed();
  states.asked('q');
  await vi.advanceTimersByTimeAsync(1_000);
  expect(log).toEqual(['update', 'update', 'q answered']);
});

it('holds an update nobody asked for until git is done', async () => {
  const { states, log, git } = kept();
  git.busy = true;
  states.changed();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(log).toEqual([]);
  git.busy = false;
  await vi.advanceTimersByTimeAsync(300);
  expect(log).toEqual(['update']);
});

it('updates again for a question asked after a change the running update may have missed', async () => {
  const { states, log } = kept();
  states.changed();
  await vi.advanceTimersByTimeAsync(500);
  states.changed();
  states.asked('q');
  await vi.advanceTimersByTimeAsync(1_000);
  expect(log).toEqual(['update', 'update']);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(log).toEqual(['update', 'update', 'q answered']);
});

it('answers a question from the running update when nothing moved since it began', async () => {
  const { states, log } = kept();
  states.changed();
  await vi.advanceTimersByTimeAsync(500);
  states.asked('q');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(log).toEqual(['update', 'q answered']);
});

it('does not hold a question for a change made after it', async () => {
  const { states, log } = kept();
  states.changed();
  states.asked('q');
  await vi.advanceTimersByTimeAsync(500);
  states.changed();
  await vi.advanceTimersByTimeAsync(500);
  expect(log).toEqual(['update', 'q answered']);
});

it('tries a failed update again when somebody asks, and not by itself', async () => {
  const { states, log } = kept([false, false, true]);
  states.changed();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(log).toEqual(['update']);
  states.asked('first');
  await vi.advanceTimersByTimeAsync(1_000);
  states.asked('second');
  await vi.advanceTimersByTimeAsync(1_000);
  expect(log).toEqual(['update', 'update', 'first failed', 'update', 'second answered']);
});
