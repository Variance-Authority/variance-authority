import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { machine, moves, type Moves, type Step } from './daemon.js';
import { indexReads, questions } from './daemon-watch.js';

/** An update takes a second here, and ends as `outcomes` says: true when none is left. */
function kept(outcomes: boolean[] = []): { readonly states: { changed(): void; asked(question: string): void }; readonly log: string[]; readonly git: { busy: boolean } } {
  const log: string[] = [];
  const git = { busy: false };
  const states = machine();
  let rest: NodeJS.Timeout | undefined;
  const take = ({ answer, next }: Step): void => {
    for (const question of answer?.questions ?? []) log.push(`${question} ${answer!.updated ? 'answered' : 'failed'}`);
    if (next === undefined) return;
    clearTimeout(rest);
    if (next === 'update') {
      log.push('update');
      setTimeout(() => take(states.ended(outcomes.shift() ?? true, Date.now())), 1_000);
    } else rest = setTimeout(() => take(states.rested(git.busy, Date.now())), next);
  };
  return { states: { changed: () => take(states.changed(Date.now())), asked: (question) => take(states.asked(question, Date.now())) }, log, git };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const IGNORED = Array.from({ length: 1_000 }, (_, at) => `out/${at}`);

it.each([
  ['what nobody can name', undefined, true, []],
  ['nothing', [], false, []],
  ['an installed package', ['node_modules/a/index.d.ts'], true, []],
  ['a nested ignore list', ['packages/a/.gitignore'], true, []],
  ['a list of attributes', ['.gitattributes'], true, []],
  ['a source file', ['src/a.ts'], true, ['git 1']],
  ["git's folder, a tool's cache and the index's own files", ['.git/index', 'node_modules/.cache/x', 'cache/source-index.bin'], false, []],
  ['what git ignores, by the lexicon', ['out/a'], false, ['git 1', 'lexicon']],
  ['a package linked from a folder git ignores', ['out/linked'], true, ['git 1', 'lexicon']],
  ['a source file after a thousand ignored ones', [...IGNORED, 'src/a.ts', 'src/b.ts'], true, ['git 1000', 'git 2']],
  ['a source file first in a flood, without asking of the rest', ['src/a.ts', ...IGNORED], true, ['git 1000']],
])('takes %s as it should', async (_, moved, updates, asked) => {
  const log: string[] = [];
  const updated = await indexReads(
    moved,
    'cache/',
    async (paths) => { log.push(`git ${paths.length}`); return paths.every((path) => path.startsWith('out/')); },
    async () => { log.push('lexicon'); return moved!.includes('out/linked'); },
  );
  expect([updated, log]).toEqual([updates, asked]);
});

it.each([
  ['the first look', false, false, () => undefined, undefined],
  ['a look nothing was heard before', true, false, () => undefined, []],
  ['moves with a name, each once', true, false, (seen: Moves) => { seen.heard(['a', 'b']); seen.heard(['a']); }, ['a', 'b']],
  ['a move nobody can name', true, false, (seen: Moves) => { seen.heard(['a']); seen.heard(undefined); }, undefined],
  ['a question of a whole checkout', true, false, (seen: Moves) => seen.asked(), []],
  ['a question of one folder of a repository', true, true, (seen: Moves) => seen.asked(), undefined],
])('tells once what moved since %s', (_, looked, partial, hear, told) => {
  const seen = moves(partial);
  if (looked) seen.since();
  hear(seen);
  expect(seen.since()).toEqual(told);
  expect(seen.since()).toEqual([]);
});

it('misses a question that was there at two looks and never heard, once for each time it is left', () => {
  const known = questions();
  expect(known.missed(['a', 'b'])).toEqual([]);
  expect([known.first('a'), known.first('a')]).toEqual([true, false]);
  expect(known.missed(['a', 'b'])).toEqual(['b']);
  expect(known.missed([])).toEqual([]);
  expect(known.first('a')).toBe(true);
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
