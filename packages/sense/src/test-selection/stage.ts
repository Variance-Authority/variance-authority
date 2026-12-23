/**
 * Where a process that is one of several puts what it recorded, until the one
 * that saw the whole run folds it.
 *
 * Kept apart from the join it feeds: what is here is a directory, a name no
 * other process will choose, and the order the contributions are read in. What
 * the fold means — one row per owner, one case per coordinate — is
 * `observed.ts`, and a seam that stages reaches for both.
 */

import { mkdirSync, rmSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { append } from '@variance-authority/core/append';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { saidAcross } from './case-said.js';
import { timedAcross } from './case-durations.js';
import { pagesAcross } from './case-visits.js';
import { packCase, settledAcross, unpackCase } from './cases.js';
import { limitAcross } from './execution-set-columns.js';
import { linesAcross } from './reached-lines.js';
import { isMissing } from './instrumented-modules.js';
import type { ObservedEyes } from './eyes-record.js';
import { joinObservations, type ObservedCase, type ObservedSubject, type ObservedTry } from './observed.js';

/**
 * Where a process that is one of several puts what it recorded.
 *
 * Playwright runs its specs in worker processes and Jest runs its test files in
 * sandboxes, and each of them can reach the index. Letting each one merge would
 * be wrong in a way that reads as success: the merge retires the previous
 * crossings of every file whose incoming row says it finished, so two workers
 * that both ran part of one spec file each write a whole-looking row and the
 * later one drops the earlier one's regions. The file is then recorded as fully
 * observed with half its crossings, and the next `--since` skips it over a line
 * the other worker walked.
 *
 * So a process that is one of several stages instead: it writes what it saw
 * into a directory the run owns, and whoever sees the whole run folds it and
 * merges once. The variable is how a worker finds the directory without a
 * channel to the parent — a forked or spawned worker inherits the environment
 * as it stood when it started, which is after {@link openStage}.
 */
export const STAGE_VARIABLE = 'VARIANCE_AUTHORITY_EXECUTION_STAGE';

/** What one process contributed, before any of it has been merged. */
export interface StagedExecution {
  readonly subjects: readonly ObservedSubject[];
  readonly cases?: readonly ObservedCase[];
  /** How many tests each owner's text declares, whether or not the run reached them. */
  readonly declared?: Readonly<Record<string, number>>;
  /** The attempts this evidence covers, each once: a passed attempt no contribution names died with its worker. */
  readonly attempts?: readonly string[];
}

/** The run's staging directory, or nothing where this process merges for itself. */
export function stagingDirectory(): string | undefined {
  const named = process.env[STAGE_VARIABLE];
  return named === undefined || named === '' ? undefined : named;
}

/**
 * Name the directory this run stages into, and empty it.
 *
 * Emptied rather than trusted: a run killed between its workers and its fold
 * leaves its contributions behind, and read by the next run they are evidence
 * of executions that did not happen at a commit nobody recorded.
 *
 * Synchronous because of when it is called. The whole mechanism rests on the
 * variable being set before the first worker is forked, and the hook a runner
 * gives its reporter for *before the run* is not always one that can be waited
 * on — Playwright's `onBegin` returns nothing. A few milliseconds once per run
 * buys the guarantee.
 */
export function openStage(directory: string): void {
  rmSync(directory, { recursive: true, force: true });
  mkdirSync(directory, { recursive: true });
  process.env[STAGE_VARIABLE] = directory;
}

/** Write one process's contribution under a name no other process will choose. */
export async function stageExecution(
  directory: string,
  staged: StagedExecution,
): Promise<void> {
  await mkdir(directory, { recursive: true });
  const temporary = resolve(directory, `.${process.pid}-${randomUUID()}.tmp`);
  await writeFile(temporary, JSON.stringify(staged));
  // Named last, so the fold never reads a contribution that is still arriving.
  await rename(temporary, `${temporary.slice(0, -4)}.json`);
}

/**
 * Every contribution this run staged, as one.
 *
 * Subjects are folded by {@link joinObservations} for the reason it exists: two
 * rows for one owner is a duplicate the encoder refuses, and two processes that
 * each ran part of a spec file are one observation of that file. Cases are
 * folded the same way through their coordinate, so a case retried in a fresh
 * worker is read twice and recorded once.
 */
export async function foldStage(directory: string): Promise<StagedExecution> {
  let names: readonly string[];
  try {
    names = await readdir(directory);
  } catch (error) {
    if (isMissing(error)) return { subjects: [] };
    throw error;
  }
  const staged: StagedExecution[] = [];
  for (const name of names.filter((name) => name.endsWith('.json'))) {
    staged.push(JSON.parse(await readFile(resolve(directory, name), 'utf8')) as StagedExecution);
  }
  // Folded in the order of what was written, never of when: workers commit
  // concurrently and no clock orders them the same way twice, while the fold
  // sums durations, joins what each case said, and keeps one fixture digest
  // per name, so the order it reads in reaches its answer. The owner first,
  // then the whole contribution, which is a total order over what can differ.
  const cases = foldCases(inWrittenOrder(staged.flatMap((one) => one.cases ?? []), caseOwner));
  const declared = new Map<string, number>();
  for (const [owner, tests] of staged.flatMap((one) => Object.entries(one.declared ?? {}))) {
    declared.set(owner, Math.max(tests, declared.get(owner) ?? 0));
  }
  const attempts = staged.flatMap((one) => one.attempts ?? []);
  return {
    subjects: joinObservations([inWrittenOrder(staged.flatMap((one) => one.subjects), (subject) => subject.owner)]),
    cases,
    ...(declared.size === 0 ? {} : { declared: Object.fromEntries(declared) }),
    ...(attempts.length === 0 ? {} : { attempts }),
  };
}

function caseOwner(observed: ObservedCase): string {
  return packCase(observed.file, observed.name, observed.id, observed.project);
}

/** What the workers wrote, ordered by who it belongs to and then by itself. */
function inWrittenOrder<T>(written: readonly T[], owner: (one: T) => string): readonly T[] {
  return written
    .map((one) => ({ one, owner: owner(one), text: JSON.stringify(one) }))
    .sort((left, right) => codeUnitOrder(left.owner, right.owner) || codeUnitOrder(left.text, right.text))
    .map(({ one }) => one);
}

/**
 * One case per coordinate. How each settled and what it cost ride beside the
 * join, which knows neither: a case retried in another worker settled once it
 * finished once, and cost both attempts. Its Eyes journals ride the same way,
 * every attempt kept: a retry is a second journal, never a replacement of the
 * first, and so does how each attempt ended. A case more than one source
 * settled keeps each source's journal apart too, as its tries.
 */
function foldCases(observations: readonly ObservedCase[]): readonly ObservedCase[] {
  const settled = new Map<
    string,
    { stopped?: boolean; duration?: number; limit?: number; said?: ObservedCase['said']; eyes?: readonly ObservedEyes[]; attempts?: NonNullable<ObservedCase['attempts']>; lines?: ObservedCase['lines'] }
  >();
  const tried = new Map<string, { readonly first: number; readonly attempt: ObservedTry; readonly observed: ObservedCase }[]>();
  const staging = observations.map((observed) => {
    const owner = caseOwner(observed);
    // The attempt the source began with orders it among the others; written order where it names none.
    const first = Math.min(...(observed.attempts ?? []).map(({ attempt }) => attempt));
    const attempt: ObservedTry = { ...(observed.stopped === undefined ? {} : { stopped: observed.stopped }), journal: observed.journal, ...(observed.lines === undefined ? {} : { lines: observed.lines }) };
    append(tried, owner, { first, attempt, observed });
    const held = settled.get(owner) ?? {};
    const eyes = [...(held.eyes ?? []), ...(observed.eyes ?? [])];
    const attempts = [...(held.attempts ?? []), ...(observed.attempts ?? [])];
    settled.set(owner, {
      ...settledAcross(held.stopped, observed.stopped),
      ...timedAcross(held.duration, observed.duration),
      ...limitAcross(held.limit, observed.limit),
      ...saidAcross(held.said, observed.said),
      ...linesAcross(held.lines, observed.lines),
      ...(held.eyes === undefined && observed.eyes === undefined ? {} : { eyes }),
      ...(held.attempts === undefined && observed.attempts === undefined ? {} : { attempts }),
    });
    return { owner, journal: observed.journal };
  });
  return joinObservations([staging]).map((subject): ObservedCase => {
    const sources = (tried.get(subject.owner) ?? []).sort((left, right) => left.first - right.first || 0);
    const tries = sources.filter(({ attempt }) => attempt.stopped !== undefined);
    return {
      ...unpackCase(subject.owner),
      ...settled.get(subject.owner),
      // In the order the attempts ran: the last one's are kept.
      ...sources.reduce<Pick<ObservedCase, 'visits' | 'endpoints'>>((held, { observed }) => pagesAcross(held, observed), {}),
      journal: subject.journal,
      ...(tries.length < 2 ? {} : { tries: tries.map(({ attempt }) => attempt) }),
    };
  });
}

/** Stop staging and take the directory back down. */
export async function closeStage(directory: string): Promise<void> {
  delete process.env[STAGE_VARIABLE];
  await rm(directory, { recursive: true, force: true });
}
