// compass: variance-authority.reach
/**
 * What `culprit` concludes, and what it has to see first.
 *
 * Nothing runs here: each rule yields the question it needs answered and goes
 * on from the answer, so the order of the questions, which is what a tree made
 * ready twice costs, is decided in the same place as the verdict.
 */

import type { RecordedFailure } from '@variance-authority/sense/recorded';
import type { RedRun } from './commands/culprit-runs.js';
import type { Ran } from './commands/culprit-trees.js';
import { startedFailing, type Found, type Tally } from './culprit-search.js';
import { OperatorError } from './exit.js';
import { short } from './merge-spelling.js';

/** Runs that settle an outcome: a test that fails half the time by chance reads as steady one time in four. */
const RUNS = 3;

/** The test of a command that names its own: every tree holds it, as every tree holds its root. */
export const WHOLE = '';

/** What a rule asks of the trees and of git; each is answered as `Answers` says. */
export type Question =
  /** `file` alone, until `runs` runs are tallied or one passed and one failed. */
  | { readonly ask: 'tally'; readonly commit: string; readonly file: string; readonly runs: number }
  /** Whether `files` pass in one command. */
  | { readonly ask: 'together'; readonly commit: string; readonly files: readonly string[] }
  /** Whether one of a few of `passed` passes there. */
  | { readonly ask: 'runsTests'; readonly commit: string; readonly passed: readonly string[] }
  /** What `commit` renamed to `file`. */
  | { readonly ask: 'renamed'; readonly commit: string; readonly file: string };

export interface Answers {
  /** Undefined when the tree could not be made ready. */
  readonly tally: Tally | undefined;
  /** Undefined when one command cannot hold the files. */
  readonly together: boolean | undefined;
  /** Undefined when the tree holds none of the files. */
  readonly runsTests: boolean | undefined;
  /** Undefined when the commit renamed nothing to it. */
  readonly renamed: string | undefined;
}

/** A rule that ends in a `T` once its questions are answered. */
export type Asking<T> = Generator<Question, T, Answers[keyof Answers]>;

export interface Verdict {
  readonly kind: 'flake' | 'order' | 'environment' | 'commit' | 'undecided';
  /** The merge a `commit` verdict names. */
  readonly commit?: string;
  /** The verdict and what it stands on, for a person. */
  readonly text: string;
}

export interface Asked {
  readonly run: RedRun;
  readonly failures: ReadonlyMap<string, RecordedFailure>;
}

// Each names its question, so the answer it gets is of that question's type.
function* tallied(commit: string, file: string, runs: number): Asking<Answers['tally']> {
  return (yield { ask: 'tally', commit, file, runs }) as Answers['tally'];
}
function* together(commit: string, files: readonly string[]): Asking<Answers['together']> {
  return (yield { ask: 'together', commit, files }) as Answers['together'];
}
function* runsTests(commit: string, passed: readonly string[]): Asking<Answers['runsTests']> {
  return (yield { ask: 'runsTests', commit, passed }) as Answers['runsTests'];
}
function* renamed(commit: string, file: string): Asking<Answers['renamed']> {
  return (yield { ask: 'renamed', commit, file }) as Answers['renamed'];
}

/** One verdict for each reason the run failed. */
export function* verdictsOf(asked: Asked): Asking<readonly Verdict[]> {
  const { run, failures } = asked;
  const verdicts: Verdict[] = [];
  const broken: string[] = [];
  // The red tree settles every file before the green one opens, so each is made ready once.
  for (const file of failures.keys()) {
    const tally = yield* readied(run.red, file, 'the run failed on');
    if (tally.failed === 0 && tally.passed === 0) throw new OperatorError(`${file} failed in run ${run.id}, and the tree of ${short(run.red)} does not hold it`);
    if (tally.failed === 0) verdicts.push(yield* passedAlone(asked, file, tally));
    else if (tally.passed > 0) verdicts.push(flake(asked, file, run.red, tally));
    else if ((yield* runsTests(run.red, failures.get(file)!.beside)) === false) {
      verdicts.push(undecided(asked, file, `${named(file)} fails at ${short(run.red)} (${of(tally, 'failed')}), and so do files that passed there in run ${run.id}: --setup does not make the tree ready, or the command does not run these files`));
    } else broken.push(file);
  }
  const suspects: string[] = [];
  for (const file of broken) {
    const tally = yield* readied(run.green, file, 'last green');
    if (tally.failed === 0) suspects.push(file);
    else if (tally.passed > 0) verdicts.push(wavers(asked, file, run.green, tally));
    else {
      const too = `${named(file)} fails at ${short(run.green)} too (${of(tally, 'failed')}), the tree run ${run.greenRun} passed on`;
      const ready = yield* runsTests(run.green, failures.get(file)!.beside);
      if (ready === true) verdicts.push({ kind: 'environment', text: `environment: ${too}\n${casesOf(asked, file)}` });
      else verdicts.push(undecided(asked, file, `${too}, and ${ready === false ? 'so do files that passed in the red run' : 'no file shows that a test can pass there'}: the environment changed, or --setup does not make the tree ready`));
    }
  }
  if (suspects.length > 0) verdicts.push(...(yield* broke(asked, suspects)));
  return verdicts;
}

/** The outcome on one of the two trees every answer stands on. */
function* readied(commit: string, file: string, which: string): Asking<Tally> {
  const tally = yield* tallied(commit, file, RUNS);
  if (tally === undefined) throw new OperatorError(`--setup failed on ${short(commit)}, the tree ${which}, and nothing can be told without it`);
  return tally;
}

/** A file that passed every run alone: a flake, unless it fails beside the files its run held and they pass without it. */
function* passedAlone(asked: Asked, file: string, tally: Tally): Asking<Verdict> {
  const { run, failures } = asked;
  const { beside } = failures.get(file)!;
  const alone = `${named(file)} passes alone (${of(tally, 'passed')})`;
  const passing = (where = '') =>
    failures.get(file)!.unsure === true
      ? undecided(asked, file, `${alone}${where}, and the record names no case it failed: a hook failed once, or the run stopped early`)
      : flake(asked, file, run.red, tally, where);
  if (beside.length === 0) return passing();
  const others = `the ${count(beside.length, 'file')} it ran with`;
  for (let ran = 0; ran < RUNS; ran += 1) {
    const passed = yield* together(run.red, [...beside, file]);
    if (passed === undefined) return undecided(asked, file, `${alone}, and ${others} are too many for one command`);
    if (passed) return passing(`, and beside ${others}`);
  }
  const fails = `fails beside ${others} (${RUNS} of ${RUNS} runs)`;
  if (yield* together(run.red, beside)) return { kind: 'order', text: `order: ${alone} and ${fails}, which ${beside.length === 1 ? 'passes' : 'pass'} without it\n${casesOf(asked, file)}` };
  return undecided(asked, file, `${alone} and ${fails}, which ${beside.length === 1 ? 'fails' : 'fail'} without it too`);
}

/** The files that fail on the red tree and not on the green one, each with the merge that broke it. */
function* broke(asked: Asked, files: readonly string[]): Asking<readonly Verdict[]> {
  const { run, failures } = asked;
  const commits = [run.green, ...run.merges.map(({ commit }) => commit)];
  const read = new Set(files.flatMap((file) => failures.get(file)!.read ?? []));
  const reached = run.merges.map((merge) => merge.files.some((file) => read.has(file)));
  // One merge the record reached outweighs all it did not, so the search halves the first kind before the second.
  const heavy = reached.filter((is) => !is).length + 1;
  const weights = [0, ...reached.map((is) => (is ? heavy : 1))];
  // The places whose tree fails what the red run passed: a failure there says nothing of the file.
  const unfit = new Set<number>();
  const search = (group: readonly string[]) => startedFailing(group, 0, run.merges.length, weights, function* (at, group): Asking<ReadonlyMap<string, Tally> | undefined> {
    if (unfit.has(at)) return undefined;
    const tallies = new Map<string, Tally>();
    for (const file of group) {
      const tally = yield* tallied(commits[at]!, file, 1);
      if (tally === undefined) return undefined;
      tallies.set(file, tally);
    }
    return tallies;
  });
  const verdicts: Verdict[] = [];
  const left = [...(yield* search(files))];
  for (let one = left.shift(); one !== undefined; one = left.shift()) {
    const again: string[] = [];
    // The tree whose failure closed the window; the last one is the red tree, checked already.
    const closed = one.kind === 'first' ? one.first : one.kind === 'between' ? one.until : run.merges.length;
    if (closed < run.merges.length) {
      for (const file of one.files) if ((yield* runsTests(commits[closed]!, failures.get(file)!.beside)) === false) again.push(file);
      if (again.length > 0) unfit.add(closed);
    }
    const files = one.files.filter((file) => !again.includes(file));
    if (again.length > 0) left.push(...(yield* search(again)));
    if (files.length > 0) verdicts.push(...(yield* settled(asked, commits, { ...one, files } as Found)));
  }
  return verdicts;
}

function* settled(asked: Asked, commits: readonly string[], found: Found): Asking<readonly Verdict[]> {
  const { run, failures } = asked;
  if (found.kind === 'mixed') return [wavers(asked, found.files[0], commits[found.at]!, (yield* tallied(commits[found.at]!, found.files[0], 1))!)];
  if (found.kind === 'between') {
    const merges = run.merges.slice(found.after, found.until);
    return [{
      kind: 'undecided',
      text: `undecided: ${found.files.map(named).join(', ')} started failing in one of ${count(merges.length, 'merge')}, and no tree between can run tests\n` +
        merges.map(({ commit, subject }) => `  ${short(commit)} ${subject}\n`).join(''),
    }];
  }
  const merge = run.merges[found.first - 1]!;
  const before = commits[found.first - 1]!;
  const others: Verdict[] = [];
  const unready = (file: string, commit: string) => others.push(undecided(asked, file, `${named(file)} started failing with ${short(merge.commit)} ${merge.subject}, and --setup failed at ${short(commit)} when it was tried again`));
  const held: { readonly file: string; readonly line: string }[] = [];
  // Every file on one tree and then on the other, so neither is made ready twice.
  const withIt = new Map<string, Tally | undefined>();
  for (const file of found.files) withIt.set(file, yield* tallied(merge.commit, file, RUNS));
  for (const file of found.files) {
    const broken = withIt.get(file);
    if (broken === undefined) {
      unready(file, merge.commit);
      continue;
    }
    if (broken.passed > 0) {
      others.push(wavers(asked, file, merge.commit, broken));
      continue;
    }
    const sound = yield* tallied(before, file, RUNS);
    if (sound === undefined) {
      unready(file, before);
      continue;
    }
    if (sound.failed > 0) {
      others.push(wavers(asked, file, before, sound));
      continue;
    }
    const was = sound.passed === 0 && file !== WHOLE ? yield* renamed(merge.commit, file) : undefined;
    if (was !== undefined) {
      others.push(undecided(asked, file, `${short(merge.commit)} ${merge.subject} renamed ${was} to ${file}, so what the test did before it is not known`));
      continue;
    }
    const without = sound.passed === 0 ? 'is not there without it' : `passes without it, at ${short(before)} (${of(sound, 'passed')})`;
    held.push({ file, line: `  ${named(file)} fails with it (${of(broken, 'failed')}) and ${without}\n${casesOf(asked, file)}` });
  }
  if (held.length === 0) return others;
  const escapes = held.map(({ file }) => escapeOf(merge, failures.get(file)!)).join('');
  return [...others, { kind: 'commit', commit: merge.commit, text: `commit: ${short(merge.commit)} ${merge.subject}\n${held.map(({ line }) => line).join('')}${escapes}` }];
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
  return { kind: 'flake', text: `flake: ${named(file)} passed ${of(tally, 'passed')} at ${short(commit)}${beside}\n${casesOf(asked, file)}` };
}

/** A file that fails steadily on the red tree and passed and failed on another: what broke it is hidden behind what wavers. */
function wavers(asked: Asked, file: string, commit: string, tally: Tally): Verdict {
  return undecided(asked, file, `${named(file)} fails every run at ${short(asked.run.red)} and passed ${of(tally, 'passed')} at ${short(commit)}: it flaked before it broke, or flakes still`);
}

function undecided(asked: Asked, file: string, why: string): Verdict {
  return { kind: 'undecided', text: `undecided: ${why}\n${casesOf(asked, file)}` };
}

/** What the run itself said failed in the file. */
function casesOf({ failures }: Asked, file: string): string {
  if (file === WHOLE) return '';
  const { cases, unsure } = failures.get(file)!;
  if (unsure === true) return '    it did not finish, and the record names no case it failed\n';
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

/** What the verdicts took, as the last line says it. */
export function ranText({ run, failures }: Asked, { files, runs, checks, trees }: Ran): string {
  const what = failures.has(WHOLE) ? 'the command' : count(files, 'test file');
  const among = run.merges.length === 0 ? `${short(run.red)}, which run ${run.greenRun} passed on` : `${trees} of the ${run.merges.length + 1} trees from ${short(run.green)}, the last green, to ${short(run.red)}`;
  return `Ran ${what}, ${count(runs, 'run')} at ${among}${checks === 0 ? '' : `, and ${count(checks, 'run')} of files that passed in the run, to see that those trees can run tests`}.${run.going === true ? ` Run ${run.id} still goes: a job that fails after this is not in the answer.` : ''}\n`;
}
