import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readRoute } from '@variance-authority/sense/story';
import { areaOf, valuesRead, type FunctionStates } from '@variance-authority/sense/test-selection';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The moves between a component's states, from a run that recorded stories to
 * the values `variance grow --function` prints: which instance a render belongs
 * to is React's to say, and the story must carry it there.
 */

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/story-moves');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const SOURCE = 'packages/react/test/fixtures/story-moves/src/orders.tsx';
const LOADING = ['truthy', 'falsy'];
const FAILED = ['falsy', 'truthy'];
const SHOWN = ['falsy', 'falsy'];

let directory: string;
let states: ReadonlyMap<string, FunctionStates | undefined>;

beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-react-moves-'));
  await execute(process.execPath, [vitest, 'run', '--config', resolve(fixture, 'vitest.config.ts')], {
    cwd: fixture,
    env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: resolve(directory, 'coverage.bin'), VARIANCE_AUTHORITY_CACHE: directory, VARIANCE_AUTHORITY_STORY: '1' },
  });
  const stories = resolve(directory, 'coverage.stories');
  const routes = new Map((await readdir(stories)).filter((name) => name.endsWith('.story')).sort().map((name) => [name, readRoute(repository, resolve(stories, name))]));
  const entries = [...routes].map(([path, { file, name }]) => ({ path, file, name, visits: 1 }));
  const tests = entries.map(({ path, file, name }) => ({ id: path, file, name, distance: 0 }));
  const regions = [['Orders', 2, 6], ['label', 9, 13]].map(([name, startLine, endLine]) => ({
    kind: 'function' as const, name: name as string, startLine: startLine as number, endLine: endLine as number, stopped: [], address: `${name}\0entry\0${1}`, tests,
  }));
  const now = areaOf([{ changes: [{ file: SOURCE, recorded: true, regions, cases: [] }] }], { packages: new Map(), functions: ['Orders', 'label'], limit: 10 });
  const values = valuesRead(repository, now, new Map([[SOURCE, undefined]]), 10, { entries, route: (path) => routes.get(path)! });
  states = new Map(values.map((one) => [one.name, one.states]));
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
    expect(states.get('label')?.moves).toEqual({ made: [], missing: [], unmade: 0, unread: 2 });
  });
});
