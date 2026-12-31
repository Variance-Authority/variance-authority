import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Question } from '@variance-authority/sense/source-index';
import { daemonFor, machine, moves, questions, tracking, type Moves, type Saw, type Step } from './daemon.js';
import type { Launch } from './daemon-run.js';
import { withRules } from './daemon-watch.js';

const asking = (kind: Question['kind']): Record<'a' | 'b' | 'c', Question> => ({ a: { kind, name: 'a' }, b: { kind, name: 'b' }, c: { kind, name: 'c' } });
const index = asking('index');
const source = asking('source');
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


/** What a look saw where nothing moved but what was told. */
const quiet = { moved: [], found: [] };
type Tracked = ReturnType<typeof tracking>;
/** `question` is asked, and git says `changes` of what it is asked. */
const looks = (state: Tracked, question: Question | undefined, changes: Saw['changes'], at: number, paths: string[] | undefined = []) =>
  state.checked(state.look(question, withRules(paths), false, at), { changes, ...quiet }, at);

it('checks rule scopes and outstanding edits, reconciling on loss, expiry or a large batch', () => {
  const state = tracking();
  const at = 1_000_000;
  const ask = (paths: string[] | undefined, changes: Saw['changes'] = clean, time = at) => {
    const look = state.look(runner.a, withRules(paths), false, time);
    state.checked(look, { changes, ...quiet }, time);
    return look;
  };
  const clean = { changed: [], gone: [] };
  // Every file is looked at once, so none is looked at beside it.
  expect(ask(undefined, { changed: ['edit'], gone: ['gone'] })).toMatchObject({ names: null, known: undefined });
  expect(ask(['.git/index', 'out/.gitignore', 'other/.gitattributes'])).toMatchObject({ names: ['edit', 'gone', 'out', 'other'], known: ['edit', 'gone', 'out', 'other'] });
  expect(ask([])).toMatchObject({ names: [], known: [] });
  expect(ask(['.gitignore']).names).toBeNull();
  expect(ask([], clean, at + 600_001)).toMatchObject({ names: null, paths: undefined, known: undefined });
  expect(ask(Array.from({ length: 201 }, (_, i) => String(i))).names).toBeNull();
});

it('looks again at what was found moved beside git, and answers only then', () => {
  const state = tracking();
  const none = { changed: [], gone: [] };
  looks(state, undefined, none, 1, undefined);
  const first = state.look(runner.a, withRules(['told']), false, 2);
  const looked = state.checked(first, { changes: none, moved: ['told'], found: withRules(['found']) }, 2);
  expect(looked).toMatchObject({ again: { names: ['found'], paths: ['found'], known: undefined }, lists: [], without: [] });
  const changes = { changed: ['found'], gone: [] };
  expect(state.checked(looked.again!, { changes, ...quiet }, 2)).toEqual({ lists: [{ question: runner.a, list: JSON.stringify(changes) }], without: [], waits: [], paths: ['told', 'found'], followUps: false });
  // Nobody can say what moved: everything is read again.
  const unsure = state.checked(state.look(runner.b, [], false, 3), { changes: none, moved: [], found: undefined }, 3);
  expect(unsure.again).toMatchObject({ names: null, paths: undefined });
});

it('gives no list for one folder of a repository, and asks git nothing', () => {
  const look = tracking().look(runner.a, withRules(['told']), true, 1);
  expect(look).toMatchObject({ names: undefined, paths: ['told'], known: undefined });
  // Even where nobody can say what moved.
  const looked = tracking().checked(look, { changes: undefined, moved: [], found: undefined }, 1);
  expect(looked).toMatchObject({ lists: [], without: [runner.a] });
  expect(looked.again).toBeUndefined();
});

it('keeps follow-ups pending for a question across a concurrent run', () => {
  const state = tracking();
  state.look(source.a, [], false, 0);
  expect(state.update()).toBe('--fast-index');
  expect(state.look(index.a, [], false, 0).followUps).toBe(true);
  state.look(runner.b, [], false, 0);
  state.look(source.b, [], false, 0);
  expect(state.update()).toBe('--wait');
  state.answered(index.a);
  expect(state.update()).toBe('--fast-index');
});

it('has a list for a runner as soon as git has read one, however long, and none where git failed', () => {
  const state = tracking();
  const changes = { changed: ['edit'], gone: [] };
  expect(looks(state, runner.a, changes, 2)).toMatchObject({ lists: [{ question: runner.a, list: JSON.stringify(changes) }], without: [] });
  expect(looks(state, runner.a, undefined, 3)).toMatchObject({ lists: [], without: [runner.a] });
  // Withheld, a long list would have the runner read the whole checkout a second time.
  const long = { changed: Array.from({ length: 1_001 }, (_, i) => String(i)), gone: [] };
  expect(looks(state, runner.a, long, 4).lists).toEqual([{ question: runner.a, list: JSON.stringify(long) }]);
  // Whoever asks about the code waits for the index.
  expect(looks(state, index.a, undefined, 5)).toMatchObject({ lists: [], without: [], waits: [index.a] });
});

it('rechecks a failed scan on the next runner question', () => {
  const state = tracking();
  looks(state, undefined, undefined, 1, undefined);
  expect(state.look(undefined, [], false, 2).names).toBeUndefined();
  expect(state.look(runner.a, [], false, 3).names).toBeNull();
});

it('leaves the follow-ups out of its updates only while a runner was the last to ask', () => {
  const state = tracking();
  expect(state.update()).toBe('--wait');
  expect(state.look(index.a, [], false, 0).followUps).toBe(false);
  state.answered(index.a);
  expect(state.update()).toBe('--wait');

  state.look(runner.a, [], false, 0);
  expect(state.update()).toBe('--fast-index');
  state.look(undefined, withRules(['edit']), false, 3);
  expect(state.update()).toBe('--fast-index');

  expect(state.look(index.b, [], false, 0).followUps).toBe(true);
  state.answered(index.b);
  expect(state.update()).toBe('--wait');
});

it('has git list again what no watcher told, or told before an update that may have read it too early', () => {
  const state = tracking();
  const saw = (moved: string[] | undefined, found: string[] | undefined): void => {
    state.checked(state.look(undefined, withRules(moved), false, 0), { changes: undefined, moved: moved ?? [], found: withRules(found) }, 0);
  };
  // One may predate the daemon.
  expect(state.begins()).toBe(true);
  state.ends(true, true);
  saw([], []);
  expect(state.begins()).toBe(false);
  state.ends(false, true);
  saw([], []);

  // Told, and no update read it yet: the next one is named the file.
  saw(['a.ts'], []);
  expect(state.begins()).toBe(false);
  // Told, read by this update, then written again through a memory map.
  state.ends(false, true);
  saw(['a.ts'], []);
  expect(state.begins()).toBe(true);

  // A failed update leaves it to the next one.
  state.ends(true, false);
  expect(state.begins()).toBe(true);
  state.ends(true, true);
  saw([], []);
  saw([], ['a.ts']);
  expect(state.begins()).toBe(true);
  state.ends(true, true);
  saw(undefined, []);
  expect(state.begins()).toBe(true);
});

const launch: Launch = () => {
  throw new Error('the rule starts nothing');
};
const WANTED = { setting: undefined, justAnswer: false, ci: false, launch, inGit: true };

it.each([
  ['nothing says otherwise', {}, { launch }],
  ['the config says so', { setting: true }, { launch }],
  ['the config says no', { setting: false }, {}],
  ['the server is only to answer', { justAnswer: true }, {}],
  ['it is in CI', { ci: true }, {}],
  ['there is nothing to start it with', { launch: undefined }, {}],
  ['the folder is outside git', { inGit: false }, { why: 'is not in a git checkout, so no daemon keeps it' }],
  ['the config says no outside git, which needs no word', { setting: false, inGit: false }, {}],
])('decides on a daemon for a connection when %s', (_when, but, decided) => {
  expect(daemonFor({ ...WANTED, ...but })).toEqual(decided);
});
