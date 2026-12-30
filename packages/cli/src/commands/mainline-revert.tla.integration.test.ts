import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, onTestFinished } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
import { reverted, revertOf } from '../../../../tools/variance-action-revert-steps.js';
import { verdictsOf, type Answers, type Question } from '../culprit-verdict.js';
import cases from './__fixtures__/mainline-revert.cases.json' with { type: 'json' };
import { committedCheckout } from './committed-checkout.fixture.js';
import { git } from './review-fixture.js';

// Test plan: tools/tla-test-plans/mainline-revert.json

/** What `culprit --format json` answers on the two merges after `green`, under runs that go as the verdict needs. */
function searched(verdict: string, [green, broke, after]: readonly [string, string, string]): { out: string; code: number } {
  // The command that never started: `npx` ends with 1 when the package is not installed.
  if (verdict === 'none') return { out: '', code: 1 };
  const answer = (question: Question): Answers[keyof Answers] => {
    if (question.ask === 'renamed') return undefined;
    if (question.ask === 'runsTests') return true;
    if (question.ask === 'together') return verdict !== 'order' || !question.files.includes('settles');
    const { commit, file, runs } = question;
    if (verdict === 'flake') return { passed: 1, failed: 1 };
    if (verdict === 'order') return { passed: runs, failed: 0 };
    if (verdict === 'environment') return { passed: 0, failed: runs };
    if (commit === broke && verdict === 'undecided') return undefined;
    if (commit === broke && file === 'wavers') return { passed: 1, failed: 1 };
    if (commit === broke && file === 'later') return { passed: runs, failed: 0 };
    return commit === green ? { passed: runs, failed: 0 } : { passed: 0, failed: runs };
  };
  const files = ['settles', ...(verdict === 'partly' ? ['wavers'] : []), ...(verdict === 'both' ? ['later'] : [])];
  const merges = [broke, after].map((commit, at) => ({ commit, subject: `change ${at + 1}`, files: ['total.txt'] }));
  const rules = verdictsOf({
    run: { id: '9', red: after, green, greenRun: '8', merges },
    failures: new Map(files.map((file) => [file, { file, cases: ['adds'], beside: ['other'], read: ['total.txt'] }])),
  });
  let step = rules.next();
  while (step.done !== true) step = rules.next(answer(step.value));
  const kinds = step.value.map(({ kind }) => kind);
  expect(kinds).toEqual({ merge: ['commit'], both: ['commit', 'commit'], partly: ['undecided', 'commit'] }[verdict] ?? [verdict]);
  return { out: JSON.stringify({ verdicts: step.value, ran: 'Ran 2 test files.' }), code: kinds.includes('undecided') ? 1 : 0 };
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

  const pull = { number: 12, head: revertOf(root, broke) };
  const other = { number: 13, head: 'revert-7-something-else', state: 'open' as const };
  const { printed, opened } = await reverted({
    root,
    culprit: searched(verdict, [green, broke, after]),
    pulls: { none: [], open: [{ ...pull, state: 'open' as const }], closed: [{ ...pull, state: 'closed' as const }], other: [other] }[revert]!,
    meanwhile: {
      ...(meanwhile === 'green' ? { green: true } : {}),
      pulls: { opened: [{ ...pull, state: 'open' as const }], other: [other] }[meanwhile] ?? [],
    },
    ...(kind === 'direct' ? { direct: broke } : {}),
    ...(kind === 'conflicts' ? { refuses: { [broke]: 'Merge conflict' } } : {}),
  });

  const reverts = (merge: string) => opened.some((one) => one.merge === merge);
  const said = (...reasons: readonly string[]) => reasons.some((reason) => printed.includes(reason));
  // A merge with no revert has its reason in the job's log, or its answer is `silent`, which no case expects.
  const answered = (merge: string): string => {
    if (reverts(merge)) return 'opened';
    if (said('passes again', 'The search named no merge', `so ${merge.slice(0, 12)} waits`) || (merge === broke && said('/pull/12 already', '/pull/12 was'))) return 'needless';
    if (said('could not decide', 'gave no answer')) return 'unsettled';
    if (merge === broke) return said('No revert was opened. Left to judge: ') ? 'unsettled' : 'silent';
    // The search names every merge at fault, and `after` is not one of them.
    return said(`commit: ${broke.slice(0, 12)}`) && !said(`commit: ${after.slice(0, 12)}`) ? 'needless' : 'silent';
  };
  return { opened: reverts(broke), broke: answered(broke), after: answered(after) };
}, 30_000);
