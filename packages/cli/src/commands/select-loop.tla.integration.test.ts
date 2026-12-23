import { cp, mkdir, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { vi } from 'vitest';
import { replaysTogether } from '../../../../tools/tla-replay.js';
import { begun, did, finished, selected, stopped, type Step, type Test } from './select-loop.fixture.js';
import { scratch } from './select-tested.fixture.js';
import cases from './__fixtures__/select-loop.cases.json' with { type: 'json' };

// The checkout is a developer's, whose index `select` builds. On a CI machine it refuses to.
vi.mock('ci-info', () => ({ isCI: false }));

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/SelectionLoop.tla */

const scratched = scratch();

/** Every history, by its next step, so that what two of them share is lived once. */
interface Moment {
  asked?: number;
  readonly next: Map<string, Moment>;
}

replaysTogether(`selects what the model does after each of ${cases.length} histories of a checkout`, cases, async (questions) => {
  const start: Moment = { next: new Map() };
  for (const [at, { after }] of questions.entries()) {
    let moment = start;
    for (const step of after) {
      const key = JSON.stringify(step);
      if (!moment.next.has(key)) moment.next.set(key, { next: new Map() });
      moment = moment.next.get(key)!;
    }
    moment.asked = at;
  }

  const home = await realpath(scratched());
  const now = join(home, 'now');
  const root = join(now, 'checkout');
  // The record is part of the checkout's state, so it is saved and put back with it.
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(now, 'cache'));
  await mkdir(root, { recursive: true });
  process.chdir(root);
  await begun(root);

  const runs: ReadonlySet<Test>[] = [];
  const live = async (moment: Moment, depth: number): Promise<void> => {
    const steps = [...moment.next];
    const runsHere = moment.asked !== undefined || steps.some(([key]) => key === '["run"]' || key === '["stop"]');
    const saved = join(home, `at-${depth}`);
    if (steps.length > 1) await cp(now, saved, { recursive: true, preserveTimestamps: true });
    const ran = runsHere ? await selected(root) : new Set<Test>();
    if (moment.asked !== undefined) runs[moment.asked] = ran;
    for (const [at, [key, next]] of steps.entries()) {
      if (at > 0) {
        process.chdir(home);
        await rm(now, { recursive: true });
        await cp(saved, now, { recursive: true, preserveTimestamps: true });
        process.chdir(root);
      }
      const step = JSON.parse(key) as Step;
      if (step[0] === 'run') await finished(root, ran);
      else if (step[0] === 'stop') await stopped(root, ran);
      else await did(root, step);
      await live(next, depth + 1);
    }
    await rm(saved, { recursive: true, force: true });
  };
  await live(start, 0);
  return runs.map((ran) => ({ runs: ran }));
}, 180_000);
