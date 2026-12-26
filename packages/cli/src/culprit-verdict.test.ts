import { expect, it } from 'vitest';
import type { RecordedFailure } from '@variance-authority/sense/recorded';
import type { Tally } from './culprit-search.js';
import { verdictsOf, type Answers, type Question, type Verdict } from './culprit-verdict.js';

const merges = ['m1', 'm2', 'm3', 'm4'].map((commit) => ({ commit, subject: `change ${commit}`, files: [`${commit}.ts`] }));
const run = { id: '9', red: 'm4', green: 'm0', greenRun: '8', merges };
const failing = (file: string): RecordedFailure => ({ file, cases: ['adds'], beside: ['other'], read: ['m3.ts'] });

type Told = { readonly [Ask in Question['ask']]?: (question: Extract<Question, { ask: Ask }>) => Answers[Ask] };

/** The verdicts under the answers `told` gives, and every question, in order. */
function judged(files: readonly string[], told: Told): { readonly verdicts: readonly Verdict[]; readonly asked: readonly string[] } {
  const asked: string[] = [];
  const rules = verdictsOf({ run, failures: new Map(files.map((file) => [file, failing(file)])) });
  let step = rules.next();
  while (step.done !== true) {
    const question = step.value;
    asked.push(`${question.ask} ${question.commit}${'file' in question ? ` ${question.file}` : ''}`);
    const answer = told[question.ask] as ((question: Question) => Answers[keyof Answers]) | undefined;
    if (answer === undefined) throw new Error(`nothing answers \`${question.ask}\``);
    step = rules.next(answer(question));
  }
  return { verdicts: step.value, asked };
}

const steady = (passes: boolean, runs: number): Tally => (passes ? { passed: runs, failed: 0 } : { passed: 0, failed: runs });
const brokenAt = (first: number) => ({ commit, runs }: { readonly commit: string; readonly runs: number }) => steady(Number(commit.slice(1)) < first, runs);

it('settles every file on the red tree before it asks about the green one', () => {
  const { asked } = judged(['a', 'b'], { tally: ({ runs }) => steady(false, runs), runsTests: () => true });
  expect(asked).toEqual(['tally m4 a', 'runsTests m4', 'tally m4 b', 'runsTests m4', 'tally m0 a', 'runsTests m0', 'tally m0 b', 'runsTests m0']);
});

it('names the merge the failure starts with, trying the one the record reached first', () => {
  const { verdicts, asked } = judged(['a'], { tally: brokenAt(3), runsTests: () => true });
  expect(verdicts).toEqual([{ kind: 'commit', commit: 'm3', text: expect.stringMatching(/^commit: m3 change m3\n/) }]);
  expect(asked[3]).toBe('tally m2 a');
});

it('answers the merges left when no tree between can be made ready', () => {
  const { verdicts } = judged(['a'], { tally: (question) => (['m0', 'm4'].includes(question.commit) ? brokenAt(3)(question) : undefined), runsTests: () => true });
  expect(verdicts).toEqual([{ kind: 'undecided', text: expect.stringContaining('undecided: a started failing in one of 4 merges') }]);
});

it('gives no verdict on a file that wavers on a tree the search tried', () => {
  const { verdicts } = judged(['a'], { tally: (question) => (question.commit === 'm2' ? { passed: 1, failed: 1 } : brokenAt(3)(question)), runsTests: () => true });
  expect(verdicts).toEqual([{ kind: 'undecided', text: expect.stringContaining('passed 1 of 2 runs at m2') }]);
});

it('gives no verdict on a file the merge renamed, and asks only where the tree before lacks it', () => {
  const { verdicts, asked } = judged(['a'], {
    tally: ({ commit, runs }) => (Number(commit.slice(1)) < 3 ? { passed: 0, failed: 0 } : steady(false, runs)), runsTests: () => true, renamed: () => 'old',
  });
  expect(verdicts).toEqual([{ kind: 'undecided', text: expect.stringContaining('m3 change m3 renamed old to a') }]);
  expect(asked.at(-1)).toBe('renamed m3 a');
});
