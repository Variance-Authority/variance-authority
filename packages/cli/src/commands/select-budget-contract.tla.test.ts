import { expect } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
import { kept, type SuiteTimes } from '@variance-authority/sense/suites';
import type { ExecutionNarrowing, TestDistance } from '@variance-authority/sense/narrowing';
import cases from './__fixtures__/select-budget-contract.cases.json' with { type: 'json' };
import { withinBudget } from './select-budget.js';
import { suiteOf } from './select-suite.fixture.js';
import type { SelectInput } from './select-reading.fixture.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/BudgetAdmission.tla */

type Edit = 'none' | 'new' | 'fast' | 'slow';
type File = 'edited' | 'far' | 'near' | 'stranger';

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

replays('admits a $edit edit under the budget, collected first: $collection', cases, (question) => {
  const edit = question.edit as Edit;
  const discovered = [paths.far, paths.near, paths.stranger, ...(edit === 'none' ? [] : [paths.edited])];
  const budget = { seconds: 2, asked: true, ...(question.collection ? { collected: new Set(discovered) } : {}) };
  const cut = withinBudget(selection(edit), times(edit), budget, home);
  const left = [...(cut.left ?? [])].sort();
  expect(cut.reading.left ?? []).toEqual(left);

  const among = (files: readonly string[]) => {
    expect(discovered).toEqual(expect.arrayContaining([...files]));
    const held = (file: File) => files.includes(paths[file]);
    return { edited: held('edited'), far: held('far'), near: held('near'), stranger: held('stranger') };
  };
  return { runs: among(kept(cut, discovered)), left: among(left) };
});
