import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect } from 'vitest';
import { decodeExecutionIndex } from '@variance-authority/sense/execution';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/run-in-part.cases.json' with { type: 'json' };
import { DISCOUNTS, RUNS, checkout, git, land, runOf, said, text } from './covering-landing-motion.fixture.js';
import { motionAgainst, motionOfLast, motionOfRuns, runsWrote, type CoveringMotion } from './covering-motion.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/RunInPart.tla */

const cwd = process.cwd();
afterEach(() => process.chdir(cwd));

/** What a comparison says of each function. One it does not name is kept. */
function outcomes(motion: CoveringMotion) {
  const { left } = said(motion);
  const moved = motion.moved!.regions.map((region) => [region.name, region.motion as string] as const);
  const unknown = motion.moved!.unmeasured!.map((region) => [region.name, 'unknown'] as const);
  distinct([...moved, ...unknown].map(([name]) => name));
  // A thinned region is still run by a case of the one test file there is.
  expect(left).toEqual(moved.filter(([, outcome]) => outcome === 'lost').map(([name]) => name));
  return { applyDiscount: 'kept', refund: 'kept', ...Object.fromEntries([...moved, ...unknown]) };
}

replays('says what the two records know of each function after $scenario', cases, async ({ base: from, history }) => {
  const { root } = await checkout();
  const edits: Record<string, number> = {};
  let over = text(edits);
  const commit = async () => {
    await writeFile(join(root, 'src/total.ts'), over);
    git(root, ['add', '-A']);
    git(root, ['commit', '--quiet', '--allow-empty', '-m', 'step']);
    return git(root, ['rev-parse', 'HEAD']);
  };
  let head = await commit();
  let last = await land(root, {}, runOf('whole'), head, over);
  const landed = [{ commit: head, execution: last.execution }];
  for (const { edited, committed, run } of history) {
    const before = { text: over, commit: head };
    if (edited !== 'none') edits[edited] = (edits[edited] ?? 0) + 1;
    over = text(edits);
    await writeFile(join(root, 'src/total.ts'), over);
    if (committed) head = await commit();
    last = await land(root, last.sections, runOf(run as keyof typeof RUNS), head, over, before);
    landed.push({ commit: head, execution: last.execution });
  }

  const base = landed[from]!;
  const answer = outcomes(await motionAgainst(last.execution, base.execution, { since: base.commit, mergeBase: base.commit }, root));
  if (history.length > 1) return answer;
  // After one run the layer it replaced is the base, so every reader of that layer answers alike.
  const full = decodeExecutionIndex(last.sections.index!);
  const wrote = await runsWrote(last.execution, { commit: head, landings: [{ files: [DISCOUNTS.file] }] });
  expect(outcomes(await motionOfRuns(full, last.execution, wrote, root))).toEqual(answer);
  expect(outcomes(await motionOfLast(full, last.execution, [DISCOUNTS.id], root))).toEqual(answer);
  expect(outcomes(await motionOfLast(full, last.execution, [DISCOUNTS.id], root, 'src/total.ts'))).toEqual(answer);
  return answer;
});
