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

import { repositoryRoot } from '@variance-authority/sense/test-selection';
import type { RecordedFailure } from '@variance-authority/sense';
import type { ParsedCulprit } from '../culprit-args.js';
import { startedFailing, type Found, type Tally } from '../culprit-search.js';
import { EXIT_CLEAN, EXIT_REVIEW, OperatorError, type ExitCode } from '../exit.js';
import { short } from '../merge-spelling.js';
import type { Streams } from './configless.js';
import { failuresOf, redRun, type RedRun } from './culprit-runs.js';
import { WHOLE, openTrees, type Trees } from './culprit-trees.js';
import { gh, type Gh } from './gh.js';

/** Runs that settle an outcome: a test that fails half the time by chance reads as steady one time in four. */
const RUNS = 3;

interface Verdict {
  readonly decided: boolean;
  readonly text: string;
}

interface Asked {
  readonly run: RedRun;
  readonly trees: Trees;
  readonly failures: ReadonlyMap<string, RecordedFailure>;
}

/** Prints one verdict for each reason the run failed, and what it took; 1 when a failure has none. */
export async function runCulprit(parsed: ParsedCulprit, streams: Pick<Streams, 'out' | 'err'>, { cwd = process.cwd(), exec = gh }: { readonly cwd?: string; readonly exec?: Gh } = {}): Promise<ExitCode> {
  const root = repositoryRoot(cwd);
  const run = await redRun(root, parsed.id, exec);
  const failed = parsed.records === undefined ? [{ file: WHOLE, cases: [], beside: [] }] : await failuresOf(root, run, parsed.records, exec);
  const trees = await openTrees(root, parsed, streams.err);
  try {
    const verdicts = await verdictsOf({ run, trees, failures: new Map(failed.map((failure) => [failure.file, failure])) });
    for (const { text } of verdicts) streams.out(`${text}\n`);
    const { files, runs, trees: tried } = trees.ran();
    const what = parsed.records === undefined ? 'the command' : count(files, 'test file');
    const among = run.merges.length === 0 ? `${short(run.red)}, which run ${run.greenRun} passed on` : `${tried} of the ${run.merges.length + 1} trees from ${short(run.green)}, the last green, to ${short(run.red)}`;
    streams.out(`Ran ${what}, ${count(runs, 'run')} at ${among}.\n`);
    return verdicts.every(({ decided }) => decided) ? EXIT_CLEAN : EXIT_REVIEW;
  } finally {
    await trees.close();
  }
}

async function verdictsOf(asked: Asked): Promise<readonly Verdict[]> {
  const { run, trees, failures } = asked;
  const verdicts: Verdict[] = [];
  const broken: string[] = [];
  // The red tree settles every file before the green one opens, so each is made ready once.
  for (const file of failures.keys()) {
    const tally = await readied(trees, run.red, file, 'the run failed on');
    if (tally.failed === 0 && tally.passed === 0) throw new OperatorError(`${file} failed in run ${run.id}, and the tree of ${short(run.red)} does not hold it`);
    if (tally.failed === 0) verdicts.push(await passedAlone(asked, file, tally));
    else if (tally.passed > 0) verdicts.push(flake(asked, file, run.red, tally));
    else broken.push(file);
  }
  const suspects: string[] = [];
  for (const file of broken) {
    const tally = await readied(trees, run.green, file, 'last green');
    if (tally.failed === 0) suspects.push(file);
    else if (tally.passed > 0) verdicts.push(flake(asked, file, run.green, tally));
    else verdicts.push({ decided: true, text: `environment: ${named(file)} fails at ${short(run.green)} too (${of(tally, 'failed')}), the tree run ${run.greenRun} passed on\n${casesOf(asked, file)}` });
  }
  if (suspects.length > 0) verdicts.push(...(await broke(asked, suspects)));
  return verdicts;
}

/** The outcome on one of the two trees every answer stands on. */
async function readied(trees: Trees, commit: string, file: string, which: string): Promise<Tally> {
  const tally = await trees.tally(commit, file, RUNS);
  if (tally === undefined) throw new OperatorError(`--setup failed on ${short(commit)}, the tree ${which}, and nothing can be told without it`);
  return tally;
}

/** A file that passed every run alone: a flake, unless it fails beside the files its run held and they pass without it. */
async function passedAlone(asked: Asked, file: string, tally: Tally): Promise<Verdict> {
  const { run, trees, failures } = asked;
  const { beside } = failures.get(file)!;
  const alone = `${named(file)} passes alone (${of(tally, 'passed')})`;
  if (beside.length === 0) return flake(asked, file, run.red, tally);
  const others = `the ${count(beside.length, 'file')} it ran with`;
  for (let ran = 0; ran < RUNS; ran += 1) {
    const passed = await trees.together(run.red, [...beside, file]);
    if (passed === undefined) return { decided: false, text: `undecided: ${alone}, and ${others} are too many for one command\n${casesOf(asked, file)}` };
    if (passed) return flake(asked, file, run.red, tally, `, and beside ${others}`);
  }
  const fails = `fails beside ${others} (${RUNS} of ${RUNS} runs)`;
  if (await trees.together(run.red, beside)) return { decided: true, text: `order: ${alone} and ${fails}, which ${beside.length === 1 ? 'passes' : 'pass'} without it\n${casesOf(asked, file)}` };
  return { decided: false, text: `undecided: ${alone} and ${fails}, which ${beside.length === 1 ? 'fails' : 'fail'} without it too\n${casesOf(asked, file)}` };
}

/** The files that fail on the red tree and not on the green one, each with the merge that broke it. */
async function broke(asked: Asked, files: readonly string[]): Promise<readonly Verdict[]> {
  const { run, trees, failures } = asked;
  const commits = [run.green, ...run.merges.map(({ commit }) => commit)];
  const read = new Set(files.flatMap((file) => failures.get(file)!.read ?? []));
  const reached = run.merges.map((merge) => merge.files.some((file) => read.has(file)));
  // One merge the record reached outweighs all it did not, so the search halves the first kind before the second.
  const heavy = reached.filter((is) => !is).length + 1;
  const weights = [0, ...reached.map((is) => (is ? heavy : 1))];
  const found = await startedFailing(files, 0, run.merges.length, weights, async (at, group) => {
    const tallies = new Map<string, Tally>();
    for (const file of group) {
      const tally = await trees.tally(commits[at]!, file, 1);
      if (tally === undefined) return undefined;
      tallies.set(file, tally);
    }
    return tallies;
  });
  const verdicts: Verdict[] = [];
  for (const one of found) verdicts.push(...(await settled(asked, commits, one)));
  return verdicts;
}

async function settled(asked: Asked, commits: readonly string[], found: Found): Promise<readonly Verdict[]> {
  const { run, trees, failures } = asked;
  if (found.kind === 'mixed') return [flake(asked, found.files[0], commits[found.at]!, (await trees.tally(commits[found.at]!, found.files[0], 1))!)];
  if (found.kind === 'between') {
    const merges = run.merges.slice(found.after, found.until);
    return [{
      decided: false,
      text: `undecided: ${found.files.map(named).join(', ')} started failing in one of ${count(merges.length, 'merge')}, and --setup failed on the trees between\n` +
        merges.map(({ commit, subject }) => `  ${short(commit)} ${subject}\n`).join(''),
    }];
  }
  const merge = run.merges[found.first - 1]!;
  const before = commits[found.first - 1]!;
  const flakes: Verdict[] = [];
  const held: { readonly file: string; readonly line: string }[] = [];
  // Every file on one tree and then on the other, so neither is made ready twice.
  const withIt = new Map<string, Tally>();
  for (const file of found.files) withIt.set(file, (await trees.tally(merge.commit, file, RUNS))!);
  for (const file of found.files) {
    const broken = withIt.get(file)!;
    if (broken.passed > 0) {
      flakes.push(flake(asked, file, merge.commit, broken));
      continue;
    }
    const sound = (await trees.tally(before, file, RUNS))!;
    if (sound.failed > 0) {
      flakes.push(flake(asked, file, before, sound));
      continue;
    }
    const without = sound.passed === 0 ? 'is not there without it' : `passes without it, at ${short(before)} (${of(sound, 'passed')})`;
    held.push({ file, line: `  ${named(file)} fails with it (${of(broken, 'failed')}) and ${without}\n${casesOf(asked, file)}` });
  }
  if (held.length === 0) return flakes;
  const escapes = held.map(({ file }) => escapeOf(merge, failures.get(file)!)).join('');
  return [...flakes, { decided: true, text: `commit: ${short(merge.commit)} ${merge.subject}\n${held.map(({ line }) => line).join('')}${escapes}` }];
}

/** What to write down when the record did not place the test among those the merge reaches. */
function escapeOf({ commit, files }: RedRun['merges'][number], { file, read }: RecordedFailure): string {
  if (file === WHOLE) return '';
  if (read === undefined) return `  The record does not say what ${file} read, so whether the merge reached it is not known.\n`;
  if (files.some((each) => read.includes(each))) return '';
  const shown = files.slice(0, 3).join(', ');
  return `  escape: ${short(commit)} changed ${files.length > 3 ? `${shown} and ${files.length - 3} more` : shown}, none of which the record says ${file} read\n`;
}

function flake(asked: Asked, file: string, commit: string, tally: Tally, beside = ''): Verdict {
  return { decided: true, text: `flake: ${named(file)} passed ${of(tally, 'passed')} at ${short(commit)}${beside}\n${casesOf(asked, file)}` };
}

/** What the run itself said failed in the file. */
function casesOf({ failures }: Asked, file: string): string {
  if (file === WHOLE) return '';
  const { cases } = failures.get(file)!;
  return cases.length === 0 ? '    it ended before it reported a case\n' : cases.map((name) => `    failed: ${name}\n`).join('');
}

function named(file: string): string {
  return file === WHOLE ? 'the command' : file;
}

function of({ passed, failed }: Tally, which: 'passed' | 'failed'): string {
  return `${which === 'passed' ? passed : failed} of ${count(passed + failed, 'run')}`;
}

function count(of: number, noun: string): string {
  return `${of} ${noun}${of === 1 ? '' : 's'}`;
}
