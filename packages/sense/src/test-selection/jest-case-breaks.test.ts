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

// jest-circus before 30.5 keeps a case's unhandled rejections through its retries; the Jest installed here empties them itself, so its events are played.
it('charges a rejection nothing handled to the attempt it came in, and to none after it', () => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'jest-case-breaks-')));
  const [file, out, plan] = [join(root, 'a.test.ts'), join(root, 'lines'), join(root, 'plan.json')];
  mkdirSync(out);
  writeFileSync(file, '');
  writeFileSync(plan, JSON.stringify({ file, out, cases: { drifts: [1, 2] }, deadline: { factor: 3, floor: 250 } }));
  vi.stubEnv(seam.PLAN_VARIABLE, plan);

  let handle: Handler | undefined;
  jest.repeatCases((handler) => (handle = handler), (test) => test.name, () => file);
  const rejections = new Map<object, Error>();
  const test = { type: 'test', name: 'drifts', errors: [] as unknown[], unhandledRejectionErrorByPromise: rejections };
  const state = { rootDescribeBlock: { type: 'describeBlock', name: 'ROOT', children: [test], errors: [] } };
  const isOn = (id: number): boolean => (realm[Symbol.for(seam.SWITCH)] as (id: number) => boolean)(id);

  handle!({ name: 'run_start' }, state);
  do {
    test.errors = [];
    handle!({ name: 'test_start', test }, state);
    if (isOn(1)) rejections.set({}, new Error('drifted'));
    isOn(2);
    test.errors.push(...rejections.values());
    handle!({ name: 'test_done', test }, state);
  } while (test.errors.length > 0);

  const lines = readdirSync(out).flatMap((name) => seam.linesOf(readFileSync(join(out, name), 'utf8')));
  expect(lines.filter((line) => 'failed' in line)).toEqual([
    { name: 'drifts', repeat: 0, hit: [1, 2], failed: false },
    expect.objectContaining({ repeat: 1, break: 1, reached: true, failed: true, message: 'drifted' }),
    { name: 'drifts', repeat: 2, break: 2, reached: true, failed: false },
    { name: 'drifts', repeat: 3, control: true, hit: [1, 2], failed: false },
  ]);
});
