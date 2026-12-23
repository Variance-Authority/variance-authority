// compass: variance-authority.reach.crossings
import type { WordColumn, ByteColumn } from './columns.js';
import { NO_PROGRAM } from './format-layout.js';
import { LAYOUT } from './record-layout.js';
import { stringTable } from './native-modules.js';

/**
 * The Node programs a test file's process started, as a record holds them: for a
 * process that ran one file, the file's own.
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
 * Every start whose loads the row does not hold, none for an empty list, or `unwatchable` where the runner's
 * process cannot be watched. A test nobody watched carries no such value at all.
 * Of an incomplete test the list is what was seen so far: only a complete one started nothing.
 * Where one process ran several files, as Playwright's worker does, each has all it started.
 */
export type StartedPrograms = readonly StartedProgram[] | 'unwatchable';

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
    const starts = typeof started === 'object' ? started : [];
    for (const { caller, program } of starts) {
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
export function startedAt(view: StartedView | 'unwatchable' | undefined, string: (id: number) => string, test: number): { readonly startedPrograms?: StartedPrograms } {
  if (view === undefined) return {};
  if (view === 'unwatchable') return { startedPrograms: view };
  const state = WATCHES[view.watch.at(test)];
  if (state === 'unwatched') return {};
  if (state === 'unwatchable') return { startedPrograms: state };
  const started: StartedProgram[] = [];
  // Whole, so the bounds are checked: a pair that ran backwards would read as a test that started none.
  const offsets = view.offsets.all();
  for (let row = offsets[test]!; row < offsets[test + 1]!; row += 1) {
    const program = view.program.at(row);
    started.push({ caller: string(view.caller.at(row)), program: program === NO_PROGRAM ? null : string(program) });
  }
  return { startedPrograms: started };
}
