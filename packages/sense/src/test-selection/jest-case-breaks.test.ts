import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import seam from './case-breaks.cjs';

/** The seam as Jest loads it: built, because it `require`s the switch by the name the build gives it. */
const jest = createRequire(import.meta.url)('../../dist/test-selection/jest-case-breaks.cjs') as typeof import('./jest-case-breaks.cjs');

type Handler = Parameters<Parameters<typeof jest.repeatCases>[0]>[0];

const RETRY = ['RETRY_TIMES', 'RETRY_IMMEDIATELY', 'WAIT_BEFORE_RETRY'].map((name) => Symbol.for(name));
const realm = globalThis as Record<symbol, unknown>;
let root: string | undefined;

afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of [...RETRY, Symbol.for(seam.SWITCH)]) delete realm[key];
  if (root !== undefined) rmSync(root, { recursive: true, force: true });
});

/** The seam over one file whose only case is `test`, tried under breaks 1 and 2: how to play it an event, and the lines it wrote. */
function seamOver(test: { readonly name: string; errors: unknown[] }) {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'jest-case-breaks-')));
  const [file, out, plan] = [join(root, 'a.test.ts'), join(root, 'lines'), join(root, 'plan.json')];
  mkdirSync(out);
  writeFileSync(file, '');
  writeFileSync(plan, JSON.stringify({ file, out, cases: { [test.name]: [1, 2] }, deadline: { factor: 1, floor: 40 } }));
  vi.stubEnv(seam.PLAN_VARIABLE, plan);

  let handle: Handler | undefined;
  jest.repeatCases((handler) => (handle = handler), (each) => each.name, () => file, (each) => each.errors[0]);
  const state = { rootDescribeBlock: { type: 'describeBlock', name: 'ROOT', children: [test], errors: [] } };
  const play = (name: string): void => handle!({ name, test }, state);
  play('run_start');
  return {
    play,
    isOn: (id: number): boolean => (realm[Symbol.for(seam.SWITCH)] as (id: number) => boolean)(id),
    lines: () => readdirSync(out).flatMap((name) => seam.linesOf(readFileSync(join(out, name), 'utf8'))),
  };
}

// jest-circus before 30.5 keeps a case's unhandled rejections through its retries; the Jest installed here empties them itself, so its events are played.
it('charges a rejection nothing handled to the attempt it came in, and to none after it', () => {
  const rejections = new Map<object, Error>();
  const test = { type: 'test', name: 'drifts', errors: [] as unknown[], unhandledRejectionErrorByPromise: rejections };
  const { play, isOn, lines } = seamOver(test);

  do {
    test.errors = [];
    play('test_start');
    if (isOn(1)) rejections.set({}, new Error('drifted'));
    isOn(2);
    test.errors.push(...rejections.values());
    play('test_done');
  } while (test.errors.length > 0);

  expect(lines().filter((line) => 'failed' in line)).toEqual([
    { name: 'drifts', repeat: 0, hit: [1, 2], failed: false },
    expect.objectContaining({ repeat: 1, break: 1, reached: true, failed: true, message: 'drifted' }),
    { name: 'drifts', repeat: 2, break: 2, reached: true, failed: false },
    { name: 'drifts', repeat: 3, control: true, hit: [1, 2], failed: false },
  ]);
});

it('calls off its deadline for an attempt that Jest\'s own limit ended first', async () => {
  type Callback = (error?: unknown) => void;
  const body = (done: Callback): void => {
    const dropped = [isOn(1), isOn(2)];
    if (!dropped.includes(true)) done();
  };
  const test = { type: 'test', name: 'waits', errors: [] as unknown[], fn: body };
  const { play, isOn } = seamOver(test);
  const attempt = (done: Callback): void => {
    test.errors = [];
    play('test_start');
    play('test_fn_start');
    test.fn(done);
  };

  attempt(() => {});
  play('test_done');
  const late = vi.fn<Callback>();
  attempt(late);
  test.errors.push(new Error('Exceeded timeout of 10 ms for a test.'));
  play('test_done');
  // The next attempt waits too: its deadline comes after the one the limit ended would have.
  await new Promise<unknown>((stopped) => attempt(stopped));

  expect(late).not.toHaveBeenCalled();
});
