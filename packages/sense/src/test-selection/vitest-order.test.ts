import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SuiteSelection, SuiteTimes } from './suite-selection.js';
import { projectsOrdered } from './vitest-order.js';
import { selectingSequencer, type SelectingOptions, type SequencerContext } from './vitest-sequencer.js';

const root = resolve('/checkout');
const project = (name: string, isolate = true) => ({ name, config: { isolate, maxWorkers: 1, sequence: { groupOrder: 0 } } });
const unit = project('unit');
const spec = (file: string, of = unit) => ({ moduleId: resolve(root, file), project: of });
const names = (specs: readonly { moduleId: string }[]) => specs.map((one) => one.moduleId.slice(root.length + 1));
const held = (files: Record<string, number>): SuiteTimes => ({ recording: 'coverage.bin', times: new Map(Object.entries(files)) });
const selection = (hops: Record<string, number>): SuiteSelection => ({ whole: new Set(), skip: new Set(), notes: [], hops: new Map(Object.entries(hops)) });

/** Vitest's context, with the results its own cache holds from the last run. */
const context = (failed: readonly string[] = [], config: object = {}): SequencerContext => ({
  config: { root, maxWorkers: 1, ...config },
  state: { getPaths: () => [] },
  cache: {
    getTestSpecificationResult: (one: { moduleId: string }) => ({ failed: failed.includes(names([one])[0]!), duration: 1 }),
    getFileTestResults: () => undefined,
    getFileStats: () => undefined,
  },
}) as unknown as SequencerContext;

const sorted = async (files: ReturnType<typeof spec>[], options: Partial<SelectingOptions>, ctx = context()) =>
  names(await new (selectingSequencer(undefined, { root, configRoot: process.cwd(), say: () => {}, ...options }))(ctx).sort(files));

describe('the order Vitest is handed the files it runs', () => {
  it('is the recorded times, longest first, when nothing says how near a file is', async () => {
    const files = [spec('a.test.ts'), spec('b.test.ts'), spec('c.test.ts')];

    expect(await sorted(files, { ordering: async () => held({ 'a.test.ts': 10, 'b.test.ts': 300, 'c.test.ts': 90 }) }))
      .toEqual(['b.test.ts', 'c.test.ts', 'a.test.ts']);
  });

  it('is nearest the change first on one worker, where no order finishes sooner', async () => {
    const files = [spec('a.test.ts'), spec('b.test.ts'), spec('c.test.ts')];

    expect(await sorted(files, {
      selection: async () => selection({ 'a.test.ts': 0, 'b.test.ts': 4, 'c.test.ts': 1 }),
      ordering: async () => held({ 'a.test.ts': 10, 'b.test.ts': 300, 'c.test.ts': 90 }),
    })).toEqual(['a.test.ts', 'c.test.ts', 'b.test.ts']);
  });

  it('puts a file that failed last time ahead of both', async () => {
    const files = [spec('a.test.ts'), spec('b.test.ts'), spec('c.test.ts')];

    expect(await sorted(files, { ordering: async () => held({ 'a.test.ts': 10, 'b.test.ts': 300, 'c.test.ts': 90 }) }, context(['a.test.ts'])))
      .toEqual(['a.test.ts', 'b.test.ts', 'c.test.ts']);
  });

  it('puts it there from Vitest 4\'s cache too, which is asked by project and path', () => {
    const cache = { getFileTestResults: (key: string) => ({ failed: key === 'unit:a.test.ts' }) };
    const ctx = { config: { root, maxWorkers: 1 }, cache };
    const times = held({ 'a.test.ts': 10, 'b.test.ts': 300 });

    expect(names(projectsOrdered([spec('b.test.ts'), spec('a.test.ts')], (one) => names([one])[0]!, ctx, { times }).files))
      .toEqual(['a.test.ts', 'b.test.ts']);
  });

  it('is said once, with the record it came from', async () => {
    const said: string[] = [];
    const Sequencer = selectingSequencer(undefined, {
      root, configRoot: process.cwd(), say: (line) => said.push(line), ordering: async () => held({ 'a.test.ts': 10, 'b.test.ts': 300 }),
    });
    const one = new Sequencer(context());
    await one.sort([spec('a.test.ts'), spec('b.test.ts')]);
    await one.sort([spec('a.test.ts'), spec('b.test.ts')]);

    expect(said).toEqual(['variance-authority: files start longest first, by the times recorded at coverage.bin']);
  });

  it('keeps the projects in the order Vitest runs them', async () => {
    const other = project('browser');
    const files = [spec('a.test.ts'), spec('b.test.ts'), spec('c.test.ts', other), spec('d.test.ts', other)];

    expect(await sorted(files, { ordering: async () => held({ 'a.test.ts': 1, 'b.test.ts': 900, 'c.test.ts': 2, 'd.test.ts': 3 }) }))
      .toEqual(['d.test.ts', 'c.test.ts', 'b.test.ts', 'a.test.ts']);
  });

  it('is the project\'s own sequencer\'s, and reads no times for it', async () => {
    class Reversing {
      async shard<T>(files: T[]): Promise<T[]> { return files; }
      async sort<T>(files: T[]): Promise<T[]> { return [...files].reverse(); }
    }
    const Sequencer = selectingSequencer(Reversing, { root, configRoot: root, say: () => {}, ordering: () => { throw new Error('read'); } });

    expect(names(await new Sequencer(context()).sort([spec('a.test.ts'), spec('b.test.ts')]))).toEqual(['b.test.ts', 'a.test.ts']);
  });

  it('is the shuffle\'s, and reads no times for it', async () => {
    // Vitest's shuffle reorders the array it is handed.
    const files = () => ['a', 'b', 'c', 'd'].map((name) => spec(`${name}.test.ts`));
    const ctx = () => context([], { sequence: { shuffle: true, seed: 1 } });

    expect(await sorted(files(), { ordering: () => { throw new Error('read'); } }, ctx())).toEqual(await sorted(files(), {}, ctx()));
  });

  it('is Vitest\'s own when no time is read', async () => {
    const files = [spec('a.test.ts'), spec('b.test.ts')];

    expect(await sorted(files, { ordering: async () => ({ unread: 'nothing is recorded there' }) })).toEqual(await sorted(files, {}));
  });
});
