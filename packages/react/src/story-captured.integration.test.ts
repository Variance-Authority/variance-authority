import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readRoute } from '@variance-authority/sense/story';
import { areaOf, valuesRead, type FunctionValues } from '@variance-authority/sense/test-selection';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * A prop a component destructured and a callback inside it tests, from a run
 * that recorded stories to the values `variance grow --function` prints: the
 * story notes what the component was handed there, and the guard is read as
 * that prop's wherever the callback tests it.
 */

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/story-captured');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const SOURCE = 'packages/react/test/fixtures/story-captured/src/lock.tsx';

let directory: string;
let lock: FunctionValues | undefined;

beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-react-captured-'));
  await execute(process.execPath, [vitest, 'run', '--config', resolve(fixture, 'vitest.config.ts')], {
    cwd: fixture,
    env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: resolve(directory, 'coverage.bin'), VARIANCE_AUTHORITY_CACHE: directory, VARIANCE_AUTHORITY_STORY: '1' },
  });
  const stories = resolve(directory, 'coverage.stories');
  const routes = new Map((await readdir(stories)).filter((name) => name.endsWith('.story')).sort().map((name) => [name, readRoute(repository, resolve(stories, name))]));
  const entries = [...routes].map(([path, { file, name }]) => ({ path, file, name, visits: 1 }));
  const tests = entries.map(({ path, file, name }) => ({ id: path, file, name, distance: 0 }));
  const regions = [{ kind: 'function' as const, name: 'Lock', startLine: 2, endLine: 9, stopped: [], address: `Lock\0entry\0${1}`, tests }];
  const now = areaOf([{ changes: [{ file: SOURCE, recorded: true, regions, cases: [] }] }], { packages: new Map(), functions: ['Lock'], limit: 10 });
  [lock] = valuesRead(repository, now, new Map([[SOURCE, undefined]]), 10, { entries, route: (path) => routes.get(path)! });
});
afterAll(() => rm(directory, { recursive: true, force: true }));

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
