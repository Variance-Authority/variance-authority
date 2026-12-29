import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { machine, moves, questions, tracking, type Moves, type Step } from './daemon.js';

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


it('checks rule scopes and outstanding edits, reconciling on loss, expiry or a large batch', () => {
  const state = tracking(false);
  const at = 1_000_000;
  const ask = (paths: string[] | undefined, time = at) => state.look('changes-a', paths, time).names;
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
  expect(tracking(true).look('changes-a', undefined, at).names).toBeUndefined();
});

it('keeps follow-ups pending for a source question across a concurrent selection', () => {
  const state = tracking(false);
  state.look('changes-a', [], 1);
  expect(state.update()).toBe('--fast-index');
  expect(state.look('symbol', [], 2).followUps).toBe(true);
  state.look('changes-b', [], 3);
  expect(state.update()).toBe('--wait');
  state.answered('symbol');
  expect(state.update()).toBe('--fast-index');
});

it('keeps each runner’s answer until delivery and leaves failed checks unanswered', () => {
  const state = tracking(false);
  const changes = { changed: ['edit'], gone: [] };
  const first = state.look('changes-a', [], 1);
  state.checked(changes, null, 2, first.reply);
  const second = state.look('changes-b', [], 3);
  state.checked(undefined, ['edit'], 4, second.reply);
  expect(state.answered('changes-b')).toBeUndefined();
  expect(state.answered('changes-a')).toBe(JSON.stringify(changes));
  expect(state.answered('changes-a')).toBeUndefined();
});

it('rechecks a failed scan on the next runner question and leaves large replies to full staging', () => {
  const state = tracking(false);
  state.checked(undefined, null, 1);
  expect(state.look(undefined, [], 2).names).toBeUndefined();
  const next = state.look('changes-a', [], 3);
  expect(next.names).toBeNull();
  state.checked({ changed: Array.from({ length: 1_001 }, (_, i) => String(i)), gone: [] }, null, 4, next.reply);
  expect(state.answered('changes-a') === undefined).toBe(true);
});

it('returns paths for recording while selection waits for a source update', () => {
  const state = tracking(false);
  const changes = { changed: ['edit'], gone: [] };
  const landing = state.look('paths-a', ['edit'], 1);
  expect(landing.names).toBeNull();
  expect(state.checked(changes, null, 2, landing.reply)).toEqual({ answer: { questions: ['paths-a'], updated: true } });
  expect(state.answered('paths-a')).toBe(JSON.stringify(changes));

  const selection = state.look('changes-b', [], 3);
  expect(selection.names).toEqual(['edit']);
  expect(state.checked(changes, ['edit'], 4, selection.reply)).toBeUndefined();
  expect(state.answered('changes-b')).toBe(JSON.stringify(changes));
});

it('leaves the follow-ups out of its updates only while a runner was the last to ask', () => {
  const state = tracking(false);
  expect(state.update()).toBe('--wait');
  expect(state.look('symbol-a', [], 1).followUps).toBe(false);
  state.answered('symbol-a');
  expect(state.update()).toBe('--wait');

  state.look('changes-a', [], 2);
  state.answered('changes-a');
  expect(state.update()).toBe('--fast-index');
  state.look(undefined, ['edit'], 3);
  expect(state.update()).toBe('--fast-index');

  expect(state.look('symbol-b', [], 4).followUps).toBe(true);
  state.answered('symbol-b');
  expect(state.update()).toBe('--wait');
});

it('declines paths if another edit arrives during the Git check or index update', () => {
  const state = tracking(false);
  const a = { changed: ['a.ts'], gone: [] };
  const b = { changed: ['a.ts', 'b.ts'], gone: [] };
  const first = state.look('changes-a', undefined, 1_000_000);
  state.checked(a, null, 1_000_001, first.reply);
  state.moved(['b.ts']);
  expect(state.answered('changes-a')).toBeUndefined();

  const second = state.look('changes-b', ['b.ts'], 1_000_002);
  state.moved(undefined);
  state.checked(b, ['a.ts', 'b.ts'], 1_000_003, second.reply);
  expect(state.answered('changes-b')).toBeUndefined();

  const third = state.look('changes-c', ['c.ts'], 1_000_004);
  state.moved(['.git']);
  const all = { changed: ['a.ts', 'b.ts', 'c.ts'], gone: [] };
  state.checked(all, ['a.ts', 'b.ts', 'c.ts'], 1_000_005, third.reply);
  expect(state.answered('changes-c')).toBe(JSON.stringify(all));
});

it('keeps a waiting list while git ignores everything heard since its check', () => {
  const state = tracking(false);
  const changes = { changed: ['a.ts'], gone: [] };
  const asked = (question: string): void => {
    state.checked(changes, null, 2, state.look(question, undefined, 1).reply);
  };

  // An update writes into a cache that git ignores.
  asked('changes-a');
  expect(state.heard('changes-a')).toEqual([]);
  state.moved(['cache/parses']);
  expect(state.heard('changes-a')).toEqual(['cache/parses']);
  state.ignored('changes-a', ['cache/parses']);
  expect(state.answered('changes-a')).toBe(JSON.stringify(changes));

  // An edit heard while git is asked about the cache.
  asked('changes-b');
  state.moved(['cache/parses']);
  state.moved(['b.ts']);
  state.ignored('changes-b', ['cache/parses']);
  expect(state.answered('changes-b')).toBeUndefined();

  // A rule that ignores itself still decides what git lists.
  asked('changes-c');
  state.moved(['.gitignore']);
  expect(state.heard('changes-c')).toEqual([]);
  expect(state.answered('changes-c')).toBeUndefined();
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
