import { replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/daemon-question.cases.json' with { type: 'json' };
import { machine, type Step } from './daemon.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/DaemonQuestion.tla */
replays('lets a question go when the index holds its edits: $steps', cases, async ({ steps }) => {
  let updates = 0;
  let said = 'nothing';
  const states = machine();
  const take: Readonly<Record<string, () => Step>> = {
    moved: () => states.changed(0),
    asked: () => states.asked({ kind: 'index', name: 'q' }, 0),
    rested: () => states.rested(false, 0),
    updated: () => states.ended(true, 0),
    failed: () => states.ended(false, 0),
  };
  // What the machine waits for: an update to end, or a rest.
  let due: 'update' | 'rest' | undefined;
  for (const step of steps.split(' ')) {
    // The answer is the last thing in a history.
    if (said !== 'nothing') return { said: `${said} before ${step}`, updates };
    const awaited = { updated: 'update', failed: 'update', rested: 'rest' }[step];
    if (awaited !== undefined) {
      if (due !== awaited) throw new Error(`${step}, and nothing of the kind is due`);
      due = undefined;
    }
    const { answer, next } = take[step]!();
    if (answer?.questions.some(({ name }) => name === 'q') === true) said = answer.updated ? 'current' : 'failed';
    if (next === 'update') updates += 1;
    if (next !== undefined) due = next === 'update' ? 'update' : 'rest';
  }
  return { said, updates };
});
