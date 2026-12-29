import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Question } from '@variance-authority/sense/source-index';
import { machine, moves, questions, tracking, type Moves, type Step } from './daemon.js';
import { withRules } from './daemon-watch.js';

const asking = (kind: Question['kind']): Record<'a' | 'b' | 'c', Question> => ({ a: { kind, name: 'a' }, b: { kind, name: 'b' }, c: { kind, name: 'c' } });
const index = asking('index');
const runner = asking('selection');

/** An update takes a second here, and ends as `outcomes` says: true when none is left. */
function kept(outcomes: boolean[] = []): { readonly states: { changed(): void; asked(question: string): void }; readonly log: string[]; readonly git: { busy: boolean } } {
  const log: string[] = [];
  const git = { busy: false };
  const states = machine();
  let rest: NodeJS.Timeout | undefined;
  const take = ({ answer, next }: Step): void => {
    for (const question of answer?.questions ?? []) log.push(`${question.name} ${answer!.updated ? 'answered' : 'failed'}`);
    if (next === undefined) return;
    clearTimeout(rest);
    if (next === 'update') {
      log.push('update');
      setTimeout(() => take(states.ended(outcomes.shift() ?? true, Date.now())), 1_000);
    } else rest = setTimeout(() => take(states.rested(git.busy, Date.now())), next);
  };
  return { states: { changed: () => take(states.changed(Date.now())), asked: (question) => take(states.asked({ kind: 'index', name: question }, Date.now())) }, log, git };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

it.each([
  ['the first look', false, () => undefined, undefined],
  ['a look nothing was heard before', true, () => undefined, []],
  ['moves with a name, each once', true, (seen: Moves) => { seen.heard(['a', 'b']); seen.heard(['a']); }, ['a', 'b']],
  ['a move nobody can name', true, (seen: Moves) => { seen.heard(['a']); seen.heard(undefined); }, undefined],
])('tells once what moved since %s', (_, looked, hear, told) => {
  const seen = moves();
  if (looked) seen.since();
  hear(seen);
  expect(seen.since()).toEqual(told);
  expect(seen.since()).toEqual([]);
});

it('misses a question that was there at two looks and never heard, once for each time it is left', () => {
  const known = questions();
  const listed = () => [asking('index').a, asking('selection').a];
  expect(known.missed(listed())).toEqual([]);
  expect([known.first(index.a), known.first(index.a)]).toEqual([true, false]);
  expect(known.missed(listed())).toEqual([runner.a]);
  expect(known.missed([])).toEqual([]);
  expect(known.first(index.a)).toBe(true);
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


it('checks rule scopes and outstanding edits, reconciling on loss, expiry or a large batch', () => {
  const state = tracking(false);
  const at = 1_000_000;
  const ask = (paths: string[] | undefined, time = at) => state.look(runner.a, withRules(paths), time).names;
  const clean = { changed: [], gone: [] };
  expect(ask(undefined)).toBeNull();
  expect(state.known()).toEqual([]);
  state.checked({ changed: ['edit'], gone: ['gone'] }, null, at);
  expect(state.known()).toEqual(['edit', 'gone']);
  expect(ask(['.git/index', 'out/.gitignore', 'other/.gitattributes'])).toEqual(['edit', 'gone', 'out', 'other']);
  state.checked(clean, ['edit', 'gone', 'out', 'other'], at);
  expect(ask([])).toEqual([]);
  expect(ask(['.gitignore'])).toBeNull();
  state.checked(clean, null, at);
  expect(ask([], at + 600_001)).toBeNull();
  state.checked(clean, null, at);
  expect(ask(Array.from({ length: 1_001 }, (_, i) => String(i)))).toBeNull();
  expect(tracking(true).look(runner.a, undefined, at).names).toBeUndefined();
});

it('keeps follow-ups pending for a source question across a concurrent selection', () => {
  const state = tracking(false);
  state.look(runner.a, [], 1);
  expect(state.update()).toBe('--fast-index');
  expect(state.look(index.a, [], 2).followUps).toBe(true);
  state.look(runner.b, [], 3);
  expect(state.update()).toBe('--wait');
  state.answered(index.a);
  expect(state.update()).toBe('--fast-index');
});

it('keeps each runner’s answer until delivery and leaves failed checks unanswered', () => {
  const state = tracking(false);
  const changes = { changed: ['edit'], gone: [] };
  const first = state.look(runner.a, [], 1);
  state.checked(changes, null, 2, first.reply);
  const second = state.look(runner.b, [], 3);
  state.checked(undefined, ['edit'], 4, second.reply);
  expect(state.answered(runner.b)).toBeUndefined();
  expect(state.answered(runner.a)).toBe(JSON.stringify(changes));
  expect(state.answered(runner.a)).toBeUndefined();
});

it('rechecks a failed scan on the next runner question and leaves large replies to full staging', () => {
  const state = tracking(false);
  state.checked(undefined, null, 1);
  expect(state.look(undefined, [], 2).names).toBeUndefined();
  const next = state.look(runner.a, [], 3);
  expect(next.names).toBeNull();
  state.checked({ changed: Array.from({ length: 1_001 }, (_, i) => String(i)), gone: [] }, null, 4, next.reply);
  expect(state.answered(runner.a) === undefined).toBe(true);
});

it('leaves the follow-ups out of its updates only while a runner was the last to ask', () => {
  const state = tracking(false);
  expect(state.update()).toBe('--wait');
  expect(state.look(index.a, [], 1).followUps).toBe(false);
  state.answered(index.a);
  expect(state.update()).toBe('--wait');

  state.look(runner.a, [], 2);
  state.answered(runner.a);
  expect(state.update()).toBe('--fast-index');
  state.look(undefined, withRules(['edit']), 3);
  expect(state.update()).toBe('--fast-index');

  expect(state.look(index.b, [], 4).followUps).toBe(true);
  state.answered(index.b);
  expect(state.update()).toBe('--wait');
});

it('declines paths if another edit arrives during the Git check or index update', () => {
  const state = tracking(false);
  const a = { changed: ['a.ts'], gone: [] };
  const b = { changed: ['a.ts', 'b.ts'], gone: [] };
  const first = state.look(runner.a, undefined, 1_000_000);
  state.checked(a, null, 1_000_001, first.reply);
  state.moved(withRules(['b.ts']));
  expect(state.answered(runner.a)).toBeUndefined();

  const second = state.look(runner.b, withRules(['b.ts']), 1_000_002);
  state.moved(undefined);
  state.checked(b, ['a.ts', 'b.ts'], 1_000_003, second.reply);
  expect(state.answered(runner.b)).toBeUndefined();

  const third = state.look(runner.c, withRules(['c.ts']), 1_000_004);
  state.moved(withRules(['.git']));
  const all = { changed: ['a.ts', 'b.ts', 'c.ts'], gone: [] };
  state.checked(all, ['a.ts', 'b.ts', 'c.ts'], 1_000_005, third.reply);
  expect(state.answered(runner.c)).toBe(JSON.stringify(all));
});

it('keeps a waiting list while git ignores everything heard since its check', () => {
  const state = tracking(false);
  const changes = { changed: ['a.ts'], gone: [] };
  const asked = (question: Question): void => {
    state.checked(changes, null, 2, state.look(question, undefined, 1).reply);
  };

  // An update writes into a cache that git ignores.
  asked(runner.a);
  expect(state.heard(runner.a)).toEqual([]);
  state.moved(withRules(['cache/parses']));
  expect(state.heard(runner.a)).toEqual(['cache/parses']);
  state.ignored(runner.a, ['cache/parses']);
  expect(state.answered(runner.a)).toBe(JSON.stringify(changes));

  // An edit heard while git is asked about the cache.
  asked(runner.b);
  state.moved(withRules(['cache/parses']));
  state.moved(withRules(['b.ts']));
  state.ignored(runner.b, ['cache/parses']);
  expect(state.answered(runner.b)).toBeUndefined();

  // A rule that ignores itself still decides what git lists.
  asked(runner.c);
  state.moved(withRules(['.gitignore']));
  expect(state.heard(runner.c)).toEqual([]);
  expect(state.answered(runner.c)).toBeUndefined();
});

it('has git list again what no watcher told, or told before an update that may have read it too early', () => {
  const state = tracking(false);
  // One may predate the daemon.
  expect(state.begins()).toBe(true);
  state.ends(true, true);
  state.unheard([], []);
  expect(state.begins()).toBe(false);
  state.ends(false, true);
  state.unheard([], []);

  // Told, and no update read it yet: the next one is named the file.
  state.unheard(['a.ts'], ['a.ts']);
  expect(state.begins()).toBe(false);
  // Told, read by this update, then written again through a memory map.
  state.ends(false, true);
  state.unheard(['a.ts'], ['a.ts']);
  expect(state.begins()).toBe(true);

  // A failed update leaves it to the next one.
  state.ends(true, false);
  expect(state.begins()).toBe(true);
  state.ends(true, true);
  state.unheard([], []);
  state.unheard([], ['a.ts']);
  expect(state.begins()).toBe(true);
  state.ends(true, true);
  state.unheard(undefined, []);
  expect(state.begins()).toBe(true);
});
