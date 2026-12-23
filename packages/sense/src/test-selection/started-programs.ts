// compass: variance-authority.reach.crossings
import type { WordColumn, ByteColumn } from './columns.js';
import { LAYOUT } from './record-layout.js';
import { stringTable } from './native-modules.js';

/**
 * The Node programs a test file started, as a record holds them.
 *
 * What a started process loads is not followed, so a test that starts one may
 * depend on files its record never names. The record says that much: which
 * module started which program.
 */

/** One start of a Node program in the process a test file ran in. */
export interface StartedProgram {
  /** The nearest repository module on the stack; the test file itself where the stack held none. */
  readonly caller: string;
  /**
   * The program's path in the repository, an installed package's file included,
   * or null for inline code, for a file outside the repository, and where the
   * command does not say which program it runs.
   */
  readonly program: string | null;
}

/**
 * Every start seen, none for an empty list, or `unwatchable` where the runner's
 * process cannot be watched. A test nobody watched carries no such value at all.
 * Of an incomplete test the list is what was seen so far: only a complete one started nothing.
 */
export type StartedPrograms = readonly StartedProgram[] | 'unwatchable';

/** What one recorder says of a test file's starts: `unwatched` where it ran the file and nobody watched. */
export type SaidStarts = StartedPrograms | 'unwatched';

/**
 * What two recorders of one test file's runs say together. One that did not
 * watch may have missed a start, so nothing the other saw makes the list whole.
 * The addon joins two records of a file the same way.
 */
export function joinedStarts(one: SaidStarts, other: SaidStarts): SaidStarts {
  if (one === 'unwatched' || other === 'unwatched') return 'unwatched';
  if (typeof one === 'string' || typeof other === 'string') return 'unwatchable';
  return [...one, ...other];
}

/** As a field of a record's test to spread: absent where nobody watched. */
export function heldStarts(started: SaidStarts | undefined): { readonly startedPrograms?: StartedPrograms } {
  return started === undefined || started === 'unwatched' ? {} : { startedPrograms: started };
}

/** The sections of the layouts after `UNWATCHED_FORMAT`. */
export const STARTED = LAYOUT.coverage.started;

export const STARTED_SECTIONS: readonly string[] = Object.values(STARTED);

/** The word a start holds for a program no file names. */
export const NO_PROGRAM = LAYOUT.coverage.noProgram;

/** What is known of a test file's starts, by the byte its row holds. */
export const WATCHES = LAYOUT.coverage.watches;

/** The columns as the addon takes them: each path handed over once and named by its index. */
export function startedRows(tests: readonly { readonly startedPrograms?: StartedPrograms }[]): {
  readonly testWatch: Uint8Array;
  readonly testStarted: Uint32Array;
  readonly startedStrings: string[];
  readonly startedCaller: Uint32Array;
  readonly startedProgram: Uint32Array;
} {
  const { strings, at } = stringTable();
  const offsets = new Uint32Array(tests.length + 1);
  const callers: number[] = [];
  const programs: number[] = [];
  const watch = Uint8Array.from(tests, ({ startedPrograms: started }, test) => {
    for (const { caller, program } of Array.isArray(started) ? started as readonly StartedProgram[] : []) {
      callers.push(at(caller));
      programs.push(program === null ? NO_PROGRAM : at(program));
    }
    offsets[test + 1] = callers.length;
    return WATCHES.indexOf(started === undefined ? 'unwatched' : started === 'unwatchable' ? started : 'watched');
  });
  return { testWatch: watch, testStarted: offsets, startedStrings: strings, startedCaller: Uint32Array.from(callers), startedProgram: Uint32Array.from(programs) };
}

/** The started programs of every test, in a snapshot that recorded them. */
export interface StartedView {
  readonly watch: ByteColumn;
  readonly offsets: WordColumn;
  readonly caller: WordColumn;
  readonly program: WordColumn;
}

/** What test `test` started, as a field to spread: absent where nobody watched. */
export function startedAt(view: StartedView | undefined, string: (id: number) => string, test: number): { readonly startedPrograms?: StartedPrograms } {
  const state = view === undefined ? 'unwatched' : WATCHES[view.watch.at(test)];
  if (view === undefined || state === 'unwatched') return {};
  if (state === 'unwatchable') return { startedPrograms: state };
  const started: StartedProgram[] = [];
  for (let row = view.offsets.at(test); row < view.offsets.at(test + 1); row += 1) {
    const program = view.program.at(row);
    started.push({ caller: string(view.caller.at(row)), program: program === NO_PROGRAM ? null : string(program) });
  }
  return { startedPrograms: started };
}
