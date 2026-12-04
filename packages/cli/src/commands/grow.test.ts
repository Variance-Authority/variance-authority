// compass: variance-authority.reach
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { storyCommand } from './evidence-gap.js';
import { block, growFixture, INDEX, PAY } from './grow.fixture.js';

const spawned = vi.hoisted(() => [] as string[]);

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  const watched = <F extends (...args: never[]) => unknown>(fn: F): F =>
    ((...args: Parameters<F>) => {
      spawned.push(String(args[0]));
      return fn(...args);
    }) as F;
  return {
    ...actual,
    spawn: watched(actual.spawn),
    spawnSync: watched(actual.spawnSync),
    execFile: watched(actual.execFile),
    execFileSync: watched(actual.execFileSync),
    exec: watched(actual.exec),
    execSync: watched(actual.execSync),
    fork: watched(actual.fork),
  };
});

const { checkout, grow } = growFixture();

const json = async (root: string, ...argv: string[]) => {
  const { code, out, err } = await grow(root, ...argv, '--format', 'json');
  expect(err).toBe('');
  expect(code).toBe(0);
  return JSON.parse(out) as {
    unguarded: { id: string; kind: string; file: string; name: string; region: string; role: string; move: string; branches: number; foreign: { files: number; cases: number } }[];
    toRead: { name: string; role: string; branches: number; tests: string[] }[];
    holes: { name: string; move?: string; unobserved: { effect: string; expose: string }[] }[];
    tests: { ref: string; file: string; name: string; line?: number; story: string }[];
  };
};

describe('variance grow', () => {
  it('names the own tests of what its package covers, and what nothing in its package guards', async () => {
    const root = await checkout();
    const answer = await json(root, '--file', 'packages/a/src/pay.ts');

    expect(answer.unguarded).toEqual([
      expect.objectContaining({ kind: 'foreign-only', name: 'fee', region: 'function', role: 'area', move: 'pin', branches: 2, foreign: { files: 1, cases: 1 } }),
      expect.objectContaining({ kind: 'unwalked', name: 'pay', region: 'branch', role: 'area', move: 'pin' }),
      expect.objectContaining({ kind: 'unwalked', name: 'refund', role: 'area', move: 'pin' }),
    ]);
    expect(answer.unguarded.map((row) => row.id)).toEqual(Array.from({ length: 3 }, () => expect.stringMatching(/^[0-9a-f]{10}$/)));
    expect(answer.toRead).toEqual([expect.objectContaining({ name: 'pay', tests: ['t1'] })]);
    expect(answer.tests).toEqual([
      { ref: 't1', file: 'packages/a/src/pay.test.ts', name: 'charges', line: 5, story: `variance story --file packages/a/src/pay.test.ts --name 'charges' --root ${root}` },
    ]);
  });

  it('cites a test whose case file is an LFS pointer on disk without a line, as one that declares no body', async () => {
    const root = await checkout();
    await writeFile(join(root, 'packages/a/src/pay.test.ts'), 'version https://git-lfs.github.com/spec/v1\noid sha256:4d7a214614ab2935c943f9e0ff69d22eadbb8f32b1258daaa5e2ca24d17e2393\nsize 22\n');
    const answer = await json(root, '--file', 'packages/a/src/pay.ts');

    expect(answer.tests).toEqual([
      { ref: 't1', file: 'packages/a/src/pay.test.ts', name: 'charges', story: `variance story --file packages/a/src/pay.test.ts --name 'charges' --root ${root}` },
    ]);
  });

  it('names no root in a story command asked from the root it reads', () => {
    expect(storyCommand({ file: 'a.test.ts', name: 'charges' }, '/repo', '/repo')).toBe("variance story --file a.test.ts --name 'charges'");
    expect(storyCommand({ file: 'a.test.ts', name: 'charges' }, '/my repo', '/elsewhere')).toBe("variance story --file a.test.ts --name 'charges' --root '/my repo'");
  });

  it('marks what shares a case with the asked function as its neighbour', async () => {
    const root = await checkout();
    const answer = await json(root, '--file', 'packages/a/src/pay.ts,packages/a/src/split.ts', '--function', 'pay');

    expect(answer.toRead).toEqual([
      expect.objectContaining({ name: 'pay', role: 'touched' }),
      expect.objectContaining({ name: 'split', role: 'neighbour', branches: 0 }),
      expect.objectContaining({ name: 'split/map.arg0', role: 'neighbour', branches: 0 }),
    ]);
  });

  it('names each test once, and the regions it ran cite it', async () => {
    const root = await checkout();
    const { out } = await grow(root, '--file', 'packages/a/src/pay.ts,packages/a/src/split.ts', '--function', 'pay');
    const answer = await json(root, '--file', 'packages/a/src/pay.ts,packages/a/src/split.ts', '--function', 'pay');

    expect(answer.toRead.map((row) => row.tests)).toEqual([['t1'], ['t1'], ['t1']]);
    expect(answer.tests.map((test) => test.ref)).toEqual(['t1']);
    expect(out.split("variance story --file packages/a/src/pay.test.ts --name 'charges'")).toHaveLength(2);
    expect(out).toContain('\n  packages/a/src/pay.ts:1-3 pay, package a, touched, 1 own case: t1\n');
  });

  it('lists a neighbour with own tests on one compact line after the rows to read, and keeps its row in the JSON', async () => {
    const root = await checkout();
    const area = ['--file', 'packages/a/src/pay.ts,packages/a/src/split.ts', '--function', 'pay'];
    const { out } = await grow(root, ...area);

    expect((await json(root, ...area)).toRead.map((row) => row.role)).toEqual(['touched', 'neighbour', 'neighbour']);
    expect(out).toContain('\n  packages/a/src/pay.ts:1-3 pay, package a, touched, 1 own case: t1\n\nNeighbours with own tests:\n  packages/a/src/split.ts:1-3 function split, 1 own, 0 foreign files\n  packages/a/src/split.ts:2 function split/map.arg0, 1 own, 0 foreign files\n\n');
    expect(out).not.toContain('already read');
  });

  it('refuses an area of only a test file, whose cases the record holds and not its lines', async () => {
    const root = await checkout();
    const { code, err } = await grow(root, '--file', 'packages/b/src/use.test.ts');

    expect(code).not.toBe(0);
    expect(err).toContain('`packages/b/src/use.test.ts` is a test file: the record holds its 1 case, not its lines, so no region of it can be said.');
  });

  it('says it looked for unguarded regions when it found none', async () => {
    const root = await checkout();
    const { out } = await grow(root, '--file', 'packages/a/src/split.ts');

    expect(out.split('\n').slice(0, 3)).toContain('unguarded: none');
  });

  it('licenses a pin on a neighbour nothing in its package guards, and a red test on the asked function', async () => {
    const root = await checkout();
    const answer = await json(root, '--file', 'packages/a/src/pay.ts,packages/a/src/rate.ts', '--function', 'fee');

    expect(answer.unguarded).toEqual([
      expect.objectContaining({ name: 'fee', role: 'touched', move: 'red' }),
      expect.objectContaining({ name: 'rate', kind: 'foreign-only', role: 'neighbour', move: 'pin' }),
      expect.objectContaining({ name: 'pay', region: 'branch', kind: 'unwalked', role: 'area', move: 'none' }),
      expect.objectContaining({ name: 'refund', kind: 'unwalked', role: 'area', move: 'none' }),
    ]);
  });

  it('prints the same bytes from the same record, ending on the counts', async () => {
    const root = await checkout();
    const first = await grow(root, '--file', 'packages/a/src/pay.ts');
    const second = await grow(root, '--file', 'packages/a/src/pay.ts');

    expect(first.code).toBe(0);
    expect(second.out).toBe(first.out);
    expect(first.out.trimEnd().split('\n').at(-1)).toBe('regions 4: to read 1, foreign-only 1, unwalked 2');
    expect(first.out).toMatch(/^ {2}[0-9a-f]{10} packages\/a\/src\/pay\.ts:2 unwalked branch pay, package a, area, pin$/mu);
    expect(first.out).toMatch(/^ {2}[0-9a-f]{10} packages\/a\/src\/pay\.ts:5-10 foreign-only function fee, package a, area, pin$/mu);
  });

  it('names a region whose only effect no test can see as an observability hole, with the move that exposes it, and offers it no test', async () => {
    const tally = [
      'let total = 0;',
      'export function sum(a: number, b: number): number {',
      '  return a + b;',
      '}',
      'export function add(n: number): void {',
      '  total += n;',
      '}',
      'export function tick(): void {',
      "  if (Date.now() % 2) throw new Error('odd');",
      '}',
      'export function roll(): void {',
      "  if (Math.random() > 0.5) throw new Error('heads');",
      '}',
      'export async function ping(): Promise<void> {',
      "  await fetch('/ping');",
      '}',
      '',
    ].join('\n');
    const index = { ...INDEX, modules: [...INDEX.modules, { file: 'packages/a/src/tally.ts', blocks: [block('sum', 2, 4, []), block('add', 5, 7, []), block('tick', 8, 10, []), block('roll', 11, 13, []), block('ping', 14, 16, [])] }] };
    const root = await checkout({ later: { pay: PAY, add: { 'packages/a/src/tally.ts': tally }, suites: { unit: index } } });
    const answer = await json(root, '--file', 'packages/a/src/tally.ts');
    const { out } = await grow(root, '--file', 'packages/a/src/tally.ts');

    expect(answer.unguarded).toEqual([expect.objectContaining({ name: 'sum', kind: 'unwalked', move: 'pin' })]);
    expect(answer.holes).toEqual([
      expect.objectContaining({ name: 'add', unobserved: [{ effect: 'module-state', expose: 'return' }] }),
      expect.objectContaining({ name: 'tick', unobserved: [{ effect: 'clock', expose: 'argument' }] }),
      expect.objectContaining({ name: 'roll', unobserved: [{ effect: 'random', expose: 'argument' }] }),
      expect.objectContaining({ name: 'ping', unobserved: [{ effect: 'fetch', expose: 'argument' }] }),
    ]);
    expect(answer.holes.map((row) => row.move)).toEqual([undefined, undefined, undefined, undefined]);
    expect(out).toMatch(/^ {2}[0-9a-f]{10} packages\/a\/src\/tally\.ts:5-7 unwalked function add, package a, area\n {4}writes module state and returns nothing: return the value it writes$/mu);
    expect(out).toContain('    reads the clock directly: take the clock as a function argument\n');
    expect(out.trimEnd().split('\n').at(-1)).toBe('regions 5: unwalked 5, observability holes 4');
  });

  it('runs no command but git', async () => {
    const root = await checkout();
    spawned.length = 0;
    const { code } = await grow(root, '--file', 'packages/a/src/pay.ts');

    expect(code).toBe(0);
    expect(spawned.filter((command) => command !== 'git')).toEqual([]);
  });
});
