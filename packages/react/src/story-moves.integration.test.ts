import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { answerStory, readHanded } from '@variance-authority/sense/story';
import { areaOf } from '@variance-authority/sense/grow-area';
import { readGrowValues, type FunctionStates, type FunctionValues } from '@variance-authority/sense/grow';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The moves between a component's states, and a prop a component destructured
 * and a callback tests, from a run that recorded stories to the values `variance
 * grow --function` prints: which instance a render belongs to is React's to say,
 * what the component was handed is the story's, and both must reach there.
 */

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/story-moves');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const SOURCE = 'packages/react/test/fixtures/story-moves/src/orders.tsx';
const LOCK = 'packages/react/test/fixtures/story-moves/src/lock.tsx';
const LOADING = ['truthy', 'falsy'];
const FAILED = ['falsy', 'truthy'];
const SHOWN = ['falsy', 'falsy'];

let directory: string;
let states: ReadonlyMap<string, FunctionStates | undefined>;
let lock: FunctionValues | undefined;

beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-react-moves-'));
  await execute(process.execPath, [vitest, 'run', '--config', resolve(fixture, 'vitest.config.ts')], {
    cwd: fixture,
    env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: resolve(directory, 'coverage.bin'), VARIANCE_AUTHORITY_CACHE: directory, VARIANCE_AUTHORITY_STORY: '1' },
  });
  const stories = resolve(directory, 'coverage.stories');
  const entries = (await readdir(stories)).filter((name) => name.endsWith('.story')).sort().map((name) => {
    const path = resolve(stories, name);
    const answer = answerStory({ path, root: repository, json: true });
    if ('refused' in answer) throw new Error(answer.refused);
    const { file, name: test } = JSON.parse(answer.text) as { file: string; name: string };
    return { path, file, name: test, visits: 1 };
  });
  const tests = entries.map(({ path, file, name }) => ({ id: path, file, name, distance: 0 }));
  const regions = (spans: [string, number, number][]) => spans.map(([name, startLine, endLine]) => ({
    kind: 'function' as const, name, startLine, endLine, stopped: [], address: `${name}\0entry\0${1}`, tests,
  }));
  const changes = [
    { file: SOURCE, recorded: true, regions: regions([['Orders', 2, 6], ['label', 9, 13]]), cases: [] },
    { file: LOCK, recorded: true, regions: regions([['Lock', 2, 9]]), cases: [] },
  ];
  const request = { root: repository, functions: ['Orders', 'label', 'Lock'], limit: 10 };
  const now = areaOf([{ changes }], { packages: new Map(), ...request });
  const values = await readGrowValues(request, { now, cuts: new Map([[SOURCE, undefined], [LOCK, undefined]]) }, {
    entries: () => entries,
    handed: (path, said) => readHanded(repository, path, said),
  }) ?? [];
  states = new Map(values.map((one) => [one.name, one.states]));
  lock = values.find((one) => one.name === 'Lock');
});
afterAll(() => rm(directory, { recursive: true, force: true }));

describe('the moves between a component\'s states', () => {
  it('names loading to shown as made, by the case that kept the component mounted through both, and no move between two lists', () => {
    expect(states.get('Orders')?.moves?.made).toEqual([
      { from: LOADING, to: SHOWN, cases: [expect.objectContaining({ name: 'shows the orders once they load' })] },
    ]);
  });

  it('names loading to failed as a move no case made, though a case reached each', () => {
    expect(states.get('Orders')?.reached.map((state) => state.outcomes)).toEqual(expect.arrayContaining([LOADING, FAILED, SHOWN]));
    expect(states.get('Orders')?.moves?.missing).toContainEqual({ from: LOADING, to: FAILED });
    expect(states.get('Orders')?.moves).toMatchObject({ unmade: 5, unread: 0 });
  });

  it('reads no move of a function no instance calls, and says so', () => {
    expect(states.get('label')?.moves).toEqual({ unread: 2 });
  });
});

describe('a prop a component destructured and a callback tests', () => {
  it('names the function class no case handed it, at the callback\'s guard, beside the classes the cases did hand', () => {
    expect(lock?.stories).toBe(2);
    const prop = lock?.params.find((param) => param.name === 'props.returnFocus');
    expect(prop?.handed.map((one) => one.class).sort()).toEqual(['false', 'true']);
    // The destructuring's default tells `undefined` apart where it is written, and only that: `null` passes it.
    expect(prop?.unhanded.map(({ class: kind, line, guard }) => ({ kind, line, guard }))).toEqual([
      { kind: 'undefined', line: 3, guard: 'props.returnFocus === undefined' },
      { kind: 'function', line: 5, guard: 'typeof props.returnFocus === "function"' },
    ]);
  });
});
