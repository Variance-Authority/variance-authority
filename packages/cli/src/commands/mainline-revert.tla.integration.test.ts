import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
import { reverted } from '../../../../tools/variance-action-revert-steps.js';
import { verdictsOf, type Answers, type Question } from '../culprit-verdict.js';
import cases from './__fixtures__/mainline-revert.cases.json' with { type: 'json' };
import { committedCheckout } from './committed-checkout.fixture.js';
import { git } from './review-fixture.js';

// Test plan: tools/tla-test-plans/mainline-revert.json

/** `culprit`'s own words for a verdict on the two merges after `green`, under runs that go as the verdict needs. */
function searched(verdict: string, [green, broke, after]: readonly [string, string, string]): { out: string; code: number } {
  const files = verdict === 'partly' ? ['settles', 'wavers'] : ['settles'];
  const answer = (question: Question): Answers[keyof Answers] => {
    if (question.ask !== 'tally') return question.ask === 'renamed' ? undefined : true;
    const { commit, file, runs } = question;
    if (verdict === 'flake') return { passed: 1, failed: 1 };
    if (commit === broke && verdict === 'undecided') return undefined;
    if (commit === broke && file === 'wavers') return { passed: 1, failed: 1 };
    return commit === green ? { passed: runs, failed: 0 } : { passed: 0, failed: runs };
  };
  const merges = [broke, after].map((commit, at) => ({ commit, subject: `change ${at + 1}`, files: ['total.txt'] }));
  const rules = verdictsOf({
    run: { id: '9', red: after, green, greenRun: '8', merges },
    failures: new Map(files.map((file) => [file, { file, cases: ['adds'], beside: ['other'], read: ['total.txt'] }])),
  });
  let step = rules.next();
  while (step.done !== true) step = rules.next(answer(step.value));
  return { out: step.value.map(({ text }) => `${text}\n`).join(''), code: step.value.every(({ decided }) => decided) ? 0 : 1 };
}

replays('$verdict on a $kind merge, its revert $revert, $meanwhile meanwhile', cases, async ({ kind, verdict, revert, meanwhile }) => {
  const root = await committedCheckout('va-mainline-', { 'total.txt': '1\n' });
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const landed = async (path: string, text: string, message: string): Promise<string> => {
    await writeFile(join(root, path), text);
    git(root, ['add', '-A']);
    git(root, ['commit', '--quiet', '-m', message]);
    return git(root, ['rev-parse', 'HEAD']);
  };
  const green = git(root, ['rev-parse', 'HEAD']);
  const broke = await landed('total.txt', '2\n', kind === 'revert' ? `Revert "one"\n\nThis reverts commit ${green}.` : 'two');
  if (kind === 'released') git(root, ['tag', 'v1.0.0']);
  const after = await (kind === 'conflicts' ? landed('total.txt', '3\n', 'three') : landed('note.txt', 'sound\n', 'a note'));

  const culprit = searched(verdict, [green, broke, after]);
  const pull = { number: 12, head: `variance/revert-${broke}` };
  const { printed, opened } = await reverted({
    root, culprit,
    pulls: revert === 'none' ? [] : [{ ...pull, state: revert === 'open' ? 'open' : 'closed' }],
    meanwhile: { ...(meanwhile === 'green' ? { green: true } : {}), pulls: meanwhile === 'opened' ? [{ ...pull, state: 'open' }] : [] },
  });

  const reverts = (merge: string) => opened.some(({ body }) => body.includes(`This reverts commit ${merge}`));
  // Nothing is needed for a merge once the branch passes, its revert exists, or every failure has another cause.
  const needless = (merge: string) =>
    printed.includes('passes again') ||
    printed.includes('No merge broke') ||
    (merge === broke ? printed.includes('/pull/12') : culprit.out.includes(broke.slice(0, 12)) && !printed.includes('could not decide'));
  const answered = (merge: string) => (reverts(merge) ? 'opened' : needless(merge) ? 'needless' : 'unsettled');
  return { opened: reverts(broke), broke: answered(broke), after: answered(after) };
}, 30_000);
