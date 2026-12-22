import { expect, it } from 'vitest';
import { replaying } from '../../../../tools/tla-plan-replaying.js';
import { kept, type SuiteTimes } from '@variance-authority/sense/suites';
import type { ExecutionNarrowing, TestDistance } from '@variance-authority/sense/narrowing';
import cases from './__fixtures__/select-budget-contract.cases.json' with { type: 'json' };
import { withinBudget } from './select-budget.js';
import { suiteOf } from './select-suite.js';
import type { SelectInput } from './select.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/BudgetAdmission.tla */

type Edit = 'none' | 'new' | 'fast' | 'slow';
type File = 'edited' | 'far' | 'near' | 'stranger';
type Plan = { edit: Edit; collection: boolean; runs: Record<File, boolean>; left: Record<File, boolean> };

const paths: Record<File, string> = {
  edited: 'test/edited.test.ts',
  far: 'test/far.test.ts',
  near: 'test/near.test.ts',
  stranger: 'test/stranger.test.ts',
};
const SOURCE = 'src/thing.ts';
const recorded: Record<Edit, number | undefined> = { none: undefined, new: undefined, fast: 1000, slow: 3000 };
const home = () => 'test';

function selection(edit: Edit) {
  const known = recorded[edit] !== undefined;
  const distances: TestDistance[] = [
    ...(known ? [{ test: paths.edited, bearing: 'precondition' as const, hops: 0, from: paths.edited }] : []),
    { test: paths.near, bearing: 'direct', hops: 1, from: SOURCE },
    { test: paths.far, bearing: 'transitive', hops: 2, from: SOURCE },
  ];
  const whole = distances.map((distance) => distance.test);
  const narrowing: ExecutionNarrowing = { whole, entered: whole, unread: [], stale: [], because: [] };
  const input: SelectInput = { at: '/cache/coverage.bin', commit: 'c0ffee', ground: { kind: 'read', narrowing, distances } };
  const changed = edit === 'none' ? [SOURCE] : [paths.edited, SOURCE];
  return { ...suiteOf(input, { from: 0, to: 2, by: 'environment' }), changed };
}

function times(edit: Edit): SuiteTimes {
  const ms = recorded[edit];
  return {
    recording: '/cache/coverage.bin',
    times: new Map([[paths.near, 1000], [paths.far, 2000], ...(ms === undefined ? [] : [[paths.edited, ms] as const])]),
  };
}

for (const exported of cases as readonly Plan[]) {
  it(`matches the generated budget admission case for a ${exported.edit} edit, collected first: ${exported.collection}`, () => {
    const plan = replaying(exported);
    const discovered = [paths.far, paths.near, paths.stranger, ...(plan.edit === 'none' ? [] : [paths.edited])];
    const budget = { seconds: 2, asked: true, ...(plan.collection ? { collected: new Set(discovered) } : {}) };
    const cut = withinBudget(selection(plan.edit), times(plan.edit), budget, home);

    const named = (files: Record<File, boolean>) => (Object.keys(paths) as File[]).filter((file) => files[file]).map((file) => paths[file]).sort();
    expect([...kept(cut, discovered)].sort()).toEqual(named(plan.runs));
    expect(cut.reading.left ?? []).toEqual(named(plan.left));
    expect([...(cut.left ?? [])].sort()).toEqual(named(plan.left));
  });
}
