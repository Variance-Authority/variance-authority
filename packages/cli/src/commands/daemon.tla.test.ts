import { replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/daemon-question.cases.json' with { type: 'json' };
import { machine } from './daemon.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/DaemonQuestion.tla */
replays('lets a question go when the index holds its edits: $steps', cases, async ({ steps }) => {
  let updates = 0;
  let said = 'nothing';
  let end = (_good: boolean): void => { throw new Error('no update runs'); };
  let rested = (): void => { throw new Error('nothing is due'); };
  const states = machine({
    update: () => {
      updates += 1;
      return new Promise((resolve) => { end = resolve; });
    },
    gitBusy: () => false,
    answered: (_, updated) => { said = updated ? 'current' : 'failed'; },
    now: () => 0,
    after: (_, then) => {
      rested = then;
      return () => { rested = () => { throw new Error('nothing is due'); }; };
    },
  });
  const take: Readonly<Record<string, () => void>> = {
    moved: () => states.changed(),
    asked: () => states.asked('q'),
    rested: () => rested(),
    updated: () => end(true),
    failed: () => end(false),
  };
  for (const step of steps.split(' ')) {
    // The answer is the last thing in a history.
    if (said !== 'nothing') return { said: `${said} before ${step}`, updates };
    take[step]!();
    // The machine goes on once the update it awaits has ended.
    await new Promise(setImmediate);
  }
  return { said, updates };
});
