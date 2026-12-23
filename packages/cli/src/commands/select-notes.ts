/**
 * What `variance select` says beside its skip list about the files it read no
 * further: unread, declined, ignored, and recorded from a text nobody kept; and
 * about the tests that started a Node program.
 */

// compass: variance-authority.reach

import { posix } from 'node:path';
import type { ExecutionNarrowing, UnfollowedProgram } from '@variance-authority/sense/narrowing';
import { listed, many } from './prose-counts.js';

/** Programs named in the notes; the rest are counted, and `--format json` holds every one. */
const NAMED = 5;

/** What the notes call a program that is inline code or a path outside the tree. */
const NO_FILE = 'a program with no file in the source';

/**
 * The changed paths the journal, the preconditions and the file graph all say
 * nothing about. They keep nothing in the run: widening on them would run the
 * whole suite for every README, and still say nothing of the fixture a test
 * reads undeclared. Counted, because each has a `read` line of its own; the one
 * to act on, a fixture read without importing it, is recognised there by name.
 */
export function unreadNotes(unread: readonly string[]): readonly string[] {
  if (unread.length === 0) return [];
  return [
    `the journal records nothing about ${many(unread.length, 'changed file')}, so ` +
      `${unread.length === 1 ? 'it keeps' : 'they keep'} no test in the run; a file read without ` +
      'importing it is named by a `/// <depends>` in the module that reads it',
  ];
}

/**
 * The changed files a suite declining relations did not measure. The graph was
 * not asked, so they are not said to be recorded nowhere: the suite said where
 * its unmeasured files go, and what it rests on is its `before`.
 */
export function declinedNotes(declined: readonly string[]): readonly string[] {
  if (declined.length === 0) return [];
  return [
    `the suite declines relations, so ${many(declined.length, 'changed file')} its record did not measure ` +
      `${declined.length === 1 ? 'keeps' : 'keep'} no test in the run; a file the suite rests on is declared in its \`before\``,
  ];
}

/** The changed files the suite's `ignore` matched, which were never read. */
export function ignoredNotes(ignored: readonly string[]): readonly string[] {
  if (ignored.length === 0) return [];
  return [
    `the suite ignores ${many(ignored.length, 'changed file')} by its \`ignore\`, ` +
      `so only a \`/// <depends>\` on ${ignored.length === 1 ? 'it' : 'one'} runs a test for ${ignored.length === 1 ? 'it' : 'them'}, or a \`preconditions\` entry, which runs every test of its run`,
  ];
}

/** One started program, and the tests it keeps from being ruled out. */
interface HeldBy extends UnfollowedProgram {
  readonly tests: string[];
}

/**
 * What the Node programs the tests started leave open, for the tests the change
 * entered nothing of: one note a program, with the line that answers for it,
 * and one for the tests ruled out on a line nothing can check. Each says what
 * the record can tell, which holds whichever leg the test runs in.
 */
export function startedNotes({ unfollowed, vouched, unwatchable = 0, entered }: ExecutionNarrowing): readonly string[] {
  const reached = new Set(entered);
  const unwatched: string[] = [];
  const programs = new Map<string, HeldBy>();
  for (const { test, started } of unfollowed ?? []) {
    if (reached.has(test)) continue;
    if (started === 'unwatched') unwatched.push(test);
    else for (const start of started) {
      const key = `${start.caller}\0${start.program ?? ''}`;
      const held = programs.get(key) ?? { ...start, tests: [] };
      programs.set(key, held);
      held.tests.push(test);
    }
  }

  const notes = [...programs.values()].slice(0, NAMED).map(programNote);
  if (programs.size > NAMED) {
    notes.push(`${programs.size - NAMED} more started programs leave tests that cannot be ruled out; \`--format json\` names each`);
  }
  if (unwatched.length > 0) {
    notes.push(`${listed(unwatched)} ${unwatched.length === 1 ? 'was' : 'were'} not watched for the Node programs a test starts, ` +
      `so ${unwatched.length === 1 ? 'it' : 'each'} cannot be ruled out until a recording watches it`);
  }
  if (unwatchable > 0) {
    notes.push(`${many(unwatchable, 'test file')} ran where a started Node program cannot be seen, ` +
      `so a change to what such a program loads selects ${unwatchable === 1 ? 'it' : 'them'} only by its other evidence`);
  }
  const trusted = (vouched ?? []).filter(({ test }) => !reached.has(test));
  if (trusted.length > 0) {
    const unread = [...new Set(trusted.flatMap(({ started }) => started.map(({ program }) => program ?? NO_FILE)))];
    notes.push(`${listed(trusted.map(({ test }) => test))} ${trusted.length === 1 ? 'is' : 'are'} ruled out by the files a \`/// <depends>\` names, ` +
      `because selection does not read what ${trusted.length === 1 ? 'it starts' : 'they start'}: ${listed(unread)}; ` +
      `a file missing from those lines selects no test${unread.length > 3 ? ', and `--format json` names each program' : ''}`);
  }
  return notes;
}

/** Why one program keeps its tests from being ruled out, and the line that would answer for it. */
function programNote({ caller, program, why, tests }: HeldBy): string {
  const open = `${listed(tests)} cannot be ruled out, because ${caller} starts ${program ?? NO_FILE}`;
  if (why === 'changed') return `${open}, which the change touches and selection does not read`;
  const follows = why === 'undeclared' && program !== null;
  return `${open}, a Node process the record did not follow; ` +
    `\`/// <depends path="${follows ? fromCaller(caller, program) : '…'}" />\` in ${caller} ` +
    `${follows ? 'lets selection follow it' : 'names what the program loads'}`;
}

/** `program` as a `/// <depends>` in `caller` spells it. */
function fromCaller(caller: string, program: string): string {
  const path = posix.relative(posix.dirname(caller), program);
  return path.startsWith('.') ? path : `./${path}`;
}

/**
 * What the recording says about itself, which outlives whichever way the answer
 * went.
 *
 * `stale` has already widened the reading — every region of such a module was
 * charged — so it cannot make the skip list wrong. It is printed because it is
 * the one number here an operator can read the recording by: it counts modules
 * recorded from a text the commit does not hold and the cache did not keep. A
 * landing keeps the text of every module it recorded over an edit, so what is
 * left is a text edited again while the suite ran, a run landed before texts
 * were kept, or a cache cleared since; the next run that loads the module
 * records it again.
 */
export function recordingNotes(
  stale: readonly string[],
  commit: string | undefined,
  given: boolean,
): readonly string[] {
  const notes: string[] = [];

  if (given) {
    notes.push(
      'a journey file does not hold which Node programs a test started, ' +
        'so a change to what such a program loads selects the test only by its other evidence',
    );
  }

  if (commit === undefined && !given) {
    notes.push(
      'the journal names no commit, so none of its line ranges could be checked against the ' +
        'text they were cut from; every changed module with a row was charged whole',
    );
  }

  if (stale.length > 0) {
    notes.push(
      `${many(stale.length, 'changed module')} ${stale.length === 1 ? 'was' : 'were'} recorded ` +
        `from a text the journal's own commit does not hold and the cache did not keep, ` +
        `so every region of ${stale.length === 1 ? 'it' : 'them'} was charged rather than read; the ` +
        `next run that loads ${stale.length === 1 ? 'it' : 'them'} records ${stale.length === 1 ? 'it' : 'them'} again`,
    );
  }

  return notes;
}
