import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { layCases } from './case-landing.js';
import type { CaseSections } from './case-record.js';
import { CrossingSets } from './crossing-sets.js';
import { encodeSetExecutionIndex } from './execution-set-format.js';

/** A case index of one case in each of `files`, every case calling the one region of `src/shared.ts`. */
function index(files: readonly string[]): Buffer {
  const tests = files.map((file) => ({ id: `${file} > one`, file, name: 'one' }));
  const sets = new CrossingSets(tests.length);
  sets.intern([]);
  const called = Uint32Array.of(sets.intern(tests.map((_, at) => at)));
  const module = {
    file: 'src/shared.ts',
    blocks: [{ kind: 'function', name: 'alpha', path: 'alpha', startLine: 1, endLine: 1, source: true }],
    called,
    loaded: new Uint8Array(1),
  };
  return encodeSetExecutionIndex({ tests, modules: [module], sets: sets.pool() });
}

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'variance-landing-growth-'));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

/** The lookups that walk an array inside the engine. */
const SCANS = ['includes', 'indexOf', 'lastIndexOf', 'find', 'findIndex', 'findLast', 'findLastIndex', 'some', 'every'] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * The array elements the engine's own scans step over in one landing: a shard
 * of `size` test files landed over an index that began at its commit and holds
 * another `size`. Each lookup that walks an array inside the engine counts the
 * whole array, the most it can walk, since no visit shows that work.
 */
async function stepsOfLanding(size: number): Promise<number> {
  const files = Array.from({ length: 2 * size }, (_, at) => `packages/p${String(at % 50)}/f${String(at)}.test.ts`);
  const [before, shard] = [files.slice(0, size), files.slice(size)];
  const previous: CaseSections = {
    index: index(before),
    last: Buffer.from(JSON.stringify({ commit: 'c0ffee', at: '2026-12-19T00:00:00.000Z', files: before, began: true, cases: before.map((file) => `${file} > one`) })),
  };
  let steps = 0;
  for (const name of SCANS) {
    const scan = Array.prototype[name] as (this: unknown[], ...args: unknown[]) => unknown;
    vi.spyOn(Array.prototype, name).mockImplementation(function (this: unknown[], ...args: unknown[]) {
      steps += this.length;
      return scan.apply(this, args);
    });
  }
  try {
    await layCases(previous, index(shard), root, { commit: 'c0ffee', tests: shard.map((file) => ({ file, complete: true })), modules: [] });
  } finally {
    vi.restoreAllMocks();
  }
  return steps;
}

describe('a shard landed at the commit its index began at', () => {
  it('scans arrays inside the engine for steps that grow with its test files, not with their square', async () => {
    const [small, large] = [await stepsOfLanding(500), await stepsOfLanding(1000)];
    expect(large).toBeLessThanOrEqual(2 * small + 1000);
  });
});
