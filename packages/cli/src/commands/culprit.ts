// compass: variance-authority.reach
/**
 * `variance culprit`: why a run on a branch went red, as one of four verdicts.
 *
 * A failing file is run again on the red tree, where a pass makes it a **flake**,
 * or an **order** failure if it fails only beside the files it ran with. It is
 * then run on the last green tree, where a failure makes it the **environment**'s.
 * What is left was broken by a **commit** between the two, and a bisect names it.
 *
 * The record orders the suspects and removes none, so a merge it did not reach
 * is still named, and said to have escaped. Nothing is reverted.
 */

import { repositoryRoot } from '@variance-authority/sense/cache-root';
import type { ParsedCulprit } from '../culprit-args.js';
import { WHOLE, ranText, verdictsOf, type Answers, type Question } from '../culprit-verdict.js';
import { EXIT_CLEAN, EXIT_REVIEW, type ExitCode } from '../exit.js';
import type { Streams } from './configless.js';
import { failuresOf, hasFailed, redRun, renamedBy } from './culprit-runs.js';
import { openTrees, type Trees } from './culprit-trees.js';
import { gh, type Gh } from './gh.js';

/** Prints one verdict for each reason the run failed, and what it took; 1 when a failure has none. */
export async function runCulprit(parsed: ParsedCulprit, streams: Pick<Streams, 'out' | 'err'>, { cwd = process.cwd(), exec = gh }: { readonly cwd?: string; readonly exec?: Gh } = {}): Promise<ExitCode> {
  const root = repositoryRoot(cwd);
  const run = await redRun(root, parsed.id, exec);
  if (parsed.records === undefined) await hasFailed(root, run, exec);
  const { failures: failed, others } = parsed.records === undefined
    ? { failures: [{ file: WHOLE, cases: [], beside: [] }], others: 0 }
    : await failuresOf(root, run, parsed.records, exec);
  // A job that tested another commit leaves the same trace as a restored cache, so the verdict says what it is without.
  if (others > 0) streams.err(`run ${run.id}: passed over ${others} record${others === 1 ? '' : 's'} made at another commit\n`);
  const asked = { run, failures: new Map(failed.map((failure) => [failure.file, failure])) };
  const trees = await openTrees(root, parsed, streams.err);
  try {
    const rules = verdictsOf(asked);
    let step = rules.next();
    while (step.done !== true) step = rules.next(await answer(root, trees, step.value));
    const verdicts = step.value;
    const ran = ranText(asked, trees.ran());
    streams.out(parsed.format === 'json' ? `${JSON.stringify({ verdicts, ran }, undefined, 2)}\n` : `${verdicts.map(({ text }) => `${text}\n`).join('')}${ran}`);
    return verdicts.some(({ kind }) => kind === 'undecided') ? EXIT_REVIEW : EXIT_CLEAN;
  } finally {
    await trees.close();
  }
}

function answer(root: string, trees: Trees, question: Question): Promise<Answers[keyof Answers]> {
  switch (question.ask) {
    case 'tally': return trees.tally(question.commit, question.file, question.runs);
    case 'together': return trees.together(question.commit, question.files);
    case 'runsTests': return trees.runsTests(question.commit, question.passed);
    case 'renamed': return renamedBy(root, question.commit, question.file);
  }
}
