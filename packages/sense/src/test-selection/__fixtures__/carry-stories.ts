/**
 * The histories a record must be carried through, each told end to end and
 * asked its last selection by a reader the caller names: in-process, or the
 * CLI in a process of its own that opens the record cold.
 * The pull-request journeys live beside their carrier in
 * `packages/cli/src/commands/carry-top-up.tla.test.ts` and
 * `carry-lifecycle.tla.integration.test.ts`, as replays of a TLA+ model.
 *
 * Every expectation is written from the labels the fixture's tests hit, never
 * read back from the code under test, and every selection is compared whole,
 * so a test missing from it and a test selected for nothing both fail.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { caseSectionsAt } from '../case-record.js';
import { writeOwnLayer } from '../own-layer.js';
import { keepRecord, type Compare } from './carry-comparison.js';
import { caseOf, commit, held, noted, owed, runElsewhere, runTests, selected, touching, walking, type Walk } from './carry-contract.js';
import { mainlineOf, movedOnto, readFrom } from './carry-moved.js';
import type { Ran, Stood } from './carry-ran.js';
import { renamedSubject, type Since } from './carry-since.js';
import type { Paths } from './carry-visits.js';

export const A = 'test/a.test.ts';
export const B = 'test/b.test.ts';
export const C = 'test/c.test.ts';

/** A reader of the selection for the change from HEAD to `next`. */
export type Ask = (walk: Walk, next: string) => Promise<readonly string[]>;

/** A component that gives `useEffect` two callbacks; `note` is a comment written inside the second. */
export const effects = (options: { readonly note?: boolean } = {}): string => [
  "hit('top');",
  'export function component(a: number, b: number) {',
  "  hit('outer');",
  '  useEffect(() => {',
  "    hit('first');",
  '  }, [a]);',
  '  useEffect(() => {',
  ...(options.note === true ? ['    // the second effect runs after the first'] : []),
  "    hit('second');",
  '  }, [b]);',
  '}',
  '',
].join('\n');

/** A function whose body branches twice; `one: false` deletes the first branch. */
export const branches = (options: { readonly one?: boolean; readonly top?: string } = {}): string => [
  "hit('top');",
  ...(options.top === undefined ? [] : [options.top]),
  'export function f(x: number) {',
  "  hit('body');",
  ...(options.one === false ? [] : ['  if (x === 1) {', "    hit('one');", '  }']),
  '  if (x === 2) {',
  "    hit('two');",
  '  }',
  '}',
  '',
].join('\n');

/** Asserts `actual` equals `expected`, noting both in the walk's artifacts. */
export function check<T>(walk: Walk, name: string, actual: T, expected: T): void {
  expect(noted(walk, name, actual, expected), name).toEqual(expected);
}

/**
 * A full recording, a comment that selects nothing, a run of other tests that
 * carries the subject's record to the commented text, and an edit inside each
 * effect, selected by the test that ran it alone.
 */
export async function commentThenRunElsewhere(ask: Ask): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B]);
    const recorded = { top: [A, B], outer: [A, B], first: [A], second: [B] };
    check(walk, 'recorded', await held(walk), { cases: recorded, rows: recorded, loadedBy: [A, B] });

    check(walk, 'a comment', await selected(walk, effects({ note: true })), []);
    await commit(walk, effects({ note: true }), 'a comment');
    await runElsewhere(walk);

    // Every region ran as it did, and keeps what entered it at the lines it stands at now.
    check(walk, 'carried', await held(walk), { cases: recorded, rows: recorded, loadedBy: [A, B] });
    check(walk, 'owed after the comment', await owed(walk), []);
    check(walk, 'an edit in the first effect', await ask(walk, touching(walk.text, 'first')), [A]);
    check(walk, 'an edit in the second effect', await ask(walk, touching(walk.text, 'second')), [B]);
  });
}

/**
 * The page paths of two tests, each on a path of its own for every label it
 * hits, over a cut that lacks the first of two callbacks, a comment inside the
 * second and a run of other tests. A region keeps the paths it ran on at the
 * lines it stands at now; one a test holds only by inheritance ran on no path
 * that is known, as {@link lackedCallbackThenComment} says which are.
 */
export async function pathsThenRunElsewhere(paths: (walk: Walk, test: string) => Promise<Paths>): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B]);
    await commit(walk, effects({ note: true }), 'a comment');
    await runElsewhere(walk);
    check(walk, 'the paths of A', await paths(walk, A), { '/top': ['top'], '/outer': ['top', 'outer'], '/first': ['top', 'outer', 'first'], '': [] });
    check(walk, 'the paths of B', await paths(walk, B), { '/top': ['top'], '/outer': ['top', 'outer'], '/second': ['top', 'outer', 'second'], '': [] });
  });
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B], { lacks: ['first'] });
    await commit(walk, effects({ note: true }), 'a comment inside the second effect');
    await runElsewhere(walk);
    check(walk, 'the paths of A', await paths(walk, A), { '/top': ['top'], '/outer': ['top', 'outer'], '/first': ['top', 'outer'], '': ['first', 'second'] });
  });
}

/**
 * A cut that lacks the first of two callbacks given to `useEffect`, a comment
 * inside the second, and a run of other tests.
 *
 * Known after the first run: top and `outer` were entered by A and B, the
 * second callback by B. The first callback is unknown: A's entry into it stands
 * on `outer`. The newer cut holds both callbacks, and the two cuts hold the
 * address `component/useEffect.arg0` a different number of times, so no
 * occurrence identifies either: each inherits `outer`'s cases, a superset. An
 * edit inside the first selects A, which ran it, and B only by inheritance.
 */
export async function lackedCallbackThenComment(ask: Ask): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B], { lacks: ['first'] });
    check(walk, 'recorded', (await held(walk)).cases, { top: [A, B], outer: [A, B], second: [B] });

    await commit(walk, effects({ note: true }), 'a comment inside the second effect');
    await runElsewhere(walk);

    const inherited = { top: [A, B], outer: [A, B], first: [A, B], second: [A, B] };
    const after = await held(walk);
    check(walk, 'carried cases', after.cases, inherited);
    check(walk, 'carried rows', after.rows, inherited);
    check(walk, 'an edit in the first effect', await ask(walk, touching(walk.text, 'first')), [A, B]);
    check(walk, 'an edit in the second effect', await ask(walk, touching(walk.text, 'second')), [A, B]);
  });
}

/**
 * A branch deleted from a function's body, which renumbers the branch after it
 * and moves every span below, and a run of the tests that edit selected.
 *
 * C only loads the module. The edit changes `f`'s body and nothing the module
 * does as it loads, so the module's region keeps C's case and its load
 * evidence; a later edit at load selects every test that loaded it.
 */
export async function branchDeletedThenRun(ask: Ask): Promise<void> {
  await walking(branches(), { [A]: ['top', 'body', 'one'], [B]: ['top', 'body', 'two'], [C]: ['top'] }, async (walk) => {
    await runTests(walk, [A, B, C]);

    // The deleted lines open a branch, so the function around it is charged too.
    const deleted = branches({ one: false });
    check(walk, 'a deleted branch', await selected(walk, deleted), [A, B]);
    await commit(walk, deleted, 'the first branch deleted');
    await runTests(walk, [A, B]);

    const after = await held(walk);
    check(walk, 'after the run', after, {
      cases: { top: [A, B, C], body: [A, B], two: [B] },
      rows: { top: [A, B, C], body: [A, B], two: [B] },
      loadedBy: [A, B, C],
    });
    check(walk, 'an edit at load', await ask(walk, branches({ one: false, top: "hit('again');" })), [A, B, C]);
    check(walk, 'an edit in the surviving branch', await ask(walk, touching(walk.text, 'two')), [B]);
  });
}

/**
 * {@link branchDeletedThenRun} with the run landing other tests only: the
 * subject's record is carried through the deletion rather than re-recorded,
 * and the module's region still keeps every case and its load evidence.
 */
export async function branchDeletedThenRunElsewhere(ask: Ask): Promise<void> {
  await walking(branches(), { [A]: ['top', 'body', 'one'], [B]: ['top', 'body', 'two'], [C]: ['top'] }, async (walk) => {
    await runTests(walk, [A, B, C]);
    await commit(walk, branches({ one: false }), 'the first branch deleted');
    await runElsewhere(walk);

    const after = await held(walk);
    check(walk, 'top cases', after.cases.top, [A, B, C]);
    check(walk, 'top rows', after.rows.top, [A, B, C]);
    check(walk, 'load', after.loadedBy, [A, B, C]);
    check(walk, 'an edit at load', await ask(walk, branches({ one: false, top: "hit('again');" })), [A, B, C]);
  });
}

/**
 * A type written at the top of the subject, which changes its text and nothing
 * it does, and a run of other tests that carries the subject's record over it.
 *
 * The edit moves every span below it, and the top level's text changed, but
 * nothing that runs did: every region keeps every case and the load evidence,
 * and an edit at load selects every test that loaded the module.
 */
export async function typeWrittenThenRunElsewhere(ask: Ask): Promise<void> {
  await walking(branches(), { [A]: ['top', 'body', 'one'], [B]: ['top', 'body', 'two'], [C]: ['top'] }, async (walk) => {
    await runTests(walk, [A, B, C]);
    // B alone ran the statements after the first branch, a region no label names, at 7-9.
    const recorded = { top: [A, B, C], body: [A, B], one: [A], two: [B] };
    check(walk, 'recorded', await held(walk), {
      cases: { ...recorded, 'continuation@7-9': [B] },
      rows: { ...recorded, 'continuation@7-9': [B] },
      loadedBy: [A, B, C],
    });

    const typed = branches({ top: 'type Unused = number;' });
    check(walk, 'a type', await selected(walk, typed), []);
    await commit(walk, typed, 'a type at the top');
    await runElsewhere(walk);

    // The same, one line lower.
    check(walk, 'carried', await held(walk), {
      cases: { ...recorded, 'continuation@8-10': [B] },
      rows: { ...recorded, 'continuation@8-10': [B] },
      loadedBy: [A, B, C],
    });
    // The top level's text changed, and nothing it does: no test is owed a run.
    check(walk, 'owed after the type', await owed(walk), []);
    check(walk, 'an edit at load', await ask(walk, branches({ top: "type Unused = number;\nhit('again');" })), [A, B, C]);
  });
}

/**
 * An import written at the top of the subject, which changes what it does as
 * it loads, and a run of other tests that carries the subject's record over it.
 *
 * A and B last ran before the edit. The edit's reading reaches the top level,
 * so the carried record holds none of their cases there: whether they still
 * run it was not measured. The comparison with the record before the edit
 * says so, and never that either no longer runs it. Their functions' bodies
 * did not change, and keep their cases.
 */
export async function importEditedThenRunElsewhere(compare: Compare): Promise<void> {
  await walking(branches(), { [A]: ['top', 'body', 'one'], [B]: ['top', 'body', 'two'] }, async (walk) => {
    await runTests(walk, [A, B]);
    const base = await keepRecord(walk, 'before the import');
    await commit(walk, branches({ top: "import { elsewhere } from './elsewhere';" }), 'an import at the top');
    await runElsewhere(walk);

    // The import reached the top level both entered, so both are owed a run.
    check(walk, 'owed after the import', await owed(walk), [A, B]);
    check(walk, 'the comparison', await compare(walk, base), { lost: 0, unmeasured: 1, left: {} });
  });
}

/**
 * A named re-export written at the top of the subject, and a run of other tests
 * that carries the subject's record over it.
 *
 * It moves an export and nothing a function does. The record holds no importer
 * to ask who reads the name, so every test that loaded the module is selected
 * and owed a run, and an edit inside a branch is still its own test's.
 */
export async function reexportWrittenThenRunElsewhere(ask: Ask): Promise<void> {
  await walking(branches(), { [A]: ['top', 'body', 'one'], [B]: ['top', 'body', 'two'], [C]: ['top'] }, async (walk) => {
    await runTests(walk, [A, B, C]);
    const reexported = branches({ top: "export { elsewhere } from './elsewhere';" });
    check(walk, 'a re-export', await ask(walk, reexported), [A, B, C]);
    await commit(walk, reexported, 'a re-export at the top');
    await runElsewhere(walk);

    check(walk, 'owed after the re-export', await owed(walk), [A, B, C]);
    check(walk, 'an edit in the first branch', await ask(walk, touching(walk.text, 'one')), [A]);
    check(walk, 'an edit in the second branch', await ask(walk, touching(walk.text, 'two')), [B]);
  });
}

/** A later partial run names its own cases after a carried edit changes the index's row numbering. */
export async function lastRunAfterCarry(ask: Ask, scope: (walk: Walk) => Promise<readonly string[]>): Promise<void> {
  // Defer the reader so the fault-injection harness installs its edit-reading mock before the landing loads.
  const { lastCaseRunOf } = await import('../case-last-run.js');
  const { recordDigest } = await import('../record-digest.js');
  const { readCommitRuns } = await import('../commit-runs-read.js');
  const { storyRunsOver } = await import('../commit-runs-text.js');
  const { storyRunFor, testPlaces } = await import('../test-places.js');
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [B, A], { storyRun: 'original' });
    const first = caseSectionsAt(walk.coverageFile);
    check(walk, 'compact last-run membership', Array.isArray(JSON.parse(Buffer.from(first.last!).toString()).cases), false);
    const before = walk.head;
    await commit(walk, effects({ note: true }), 'a comment before a partial run');
    await runElsewhere(walk);
    await runTests(walk, [A], { storyRun: 'rerun' });
    check(walk, 'the before commit survives the carry', lastCaseRunOf(caseSectionsAt(walk.coverageFile))?.before, before);
    check(walk, 'the first effect still selects only its observer', await ask(walk, touching(walk.text, 'first')), [A]);
    check(walk, 'the carried effect keeps its observer', await ask(walk, touching(walk.text, 'second')), [B]);
    check(walk, 'only the last run owns the scope', await scope(walk), [caseOf(A)]);
    const digest = recordDigest(await readFile(walk.coverageFile));
    const runs = storyRunsOver(await readCommitRuns(walk.coverageFile), digest);
    const { places } = testPlaces({ commit: walk.head, runs, tests: [A, B] });
    check(walk, 'cycles of the rerun and carried case', [A, B].map((file) => storyRunFor(places.get(file), { file, id: caseOf(file), name: 'runs' })), ['rerun', 'original']);
  });
}

/**
 * A run of both tests, a commit of an edit inside the first effect, a run of A
 * alone and a run of other tests, with each step asked where, when and over
 * which text the test files a line names last ran.
 *
 * B last ran in the first landing and nothing since ran it: the later landings
 * carry it, and none re-dates it or says it ran over the asked text. A ran over
 * HEAD's text, the one asked. Whether a region is the same in both texts is
 * `covering`'s verdict, and is asked of it.
 */
export async function ranThenCommittedElsewhere(ask: Ran): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    const landings: [string, number, number][] = [];
    const landing = async (name: string, body: () => Promise<void>): Promise<void> => {
      const from = Date.now();
      await body();
      landings.push([name, from, Date.now()]);
    };
    const commits: Record<string, string> = {};
    const named = (when: string): string => landings.find(([, from, to]) => from <= Date.parse(when) && Date.parse(when) <= to)?.[0] ?? when;
    // Each stand by the commit and the landings the walk named, so a landing
    // that re-dated it or said it ran over the asked text shows as the wrong name.
    const read = (stood: Readonly<Record<string, Stood>>): Record<string, unknown> => Object.fromEntries(Object.entries(stood).map(([test, { commit, landed, text, held }]) => [test, {
      commit: commits[commit] ?? commit,
      landed: landed === undefined ? 'not held' : `${named(landed.first)} to ${named(landed.latest)}, runs ${String(landed.runs)}`,
      ran: text === undefined ? 'not said' : text === 'asked' ? 'the asked text' : 'another text',
      ...(held === undefined ? {} : { held: held ? 'a text' : 'no text' }),
    }]));
    const lines = walk.text.split('\n');
    const second = { line: lines.findIndex((line) => line.includes("hit('second')")) + 1 };
    const component = { lines: { startLine: lines.findIndex((line) => line.startsWith('export function component')) + 1, endLine: lines.lastIndexOf('}') + 1 } };

    commits[walk.head] = 'the first commit';
    await landing('both', () => runTests(walk, [A, B]));
    await commit(walk, touching(walk.text, 'first'), 'an edit inside the first effect');
    commits[walk.head] = 'the second commit';
    await landing('A alone', () => runTests(walk, [A]));

    const b = { commit: 'the first commit', landed: 'both to both, runs 1', ran: 'another text', held: 'a text' };
    check(walk, 'the second effect', read(await ask(walk, second)), { [B]: b });
    check(walk, 'the component', read(await ask(walk, component)), {
      [A]: { commit: 'the second commit', landed: 'A alone to A alone, runs 1', ran: 'the asked text' },
      [B]: b,
    });

    await landing('elsewhere', () => runElsewhere(walk));
    check(walk, 'the second effect after a run of other tests', read(await ask(walk, second)), { [B]: b });
  });
}

/**
 * A full recording, a commit inside the first effect and a run of both tests,
 * so the record already holds the change, asked what the change since the first
 * commit reached: the record is how the change reads, never what it is. A
 * commit it does not hold, inside the second effect, joins the answer, and the
 * first effect stays in it.
 */
export async function changeRecordedThenAsked(ask: Since): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B]);
    const base = walk.head;

    await commit(walk, touching(walk.text, 'first'), 'an edit inside the first effect');
    await runTests(walk, [A, B]);
    check(walk, 'a change the record holds, the tree clean', await ask(walk, base), [A]);

    await commit(walk, touching(walk.text, 'second'), 'an edit inside the second effect');
    check(walk, 'a change the record holds part of', await ask(walk, base), [A, B]);
  });
}

/**
 * A full recording, the subject renamed on the mainline with its text kept,
 * and an edit inside the first effect under the new name: the record ran the
 * old name, and a path is the file, so nothing the record holds answers for the
 * new one.
 */
export async function renamedThenEdited(ask: Since): Promise<void> {
  const moved = 'src/moved-subject.ts';
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B]);
    const mainline = await renamedSubject(walk, moved);
    await writeFile(join(walk.root, moved), touching(walk.text, 'first'));

    check(walk, 'an edit under the name the mainline gave it', await ask(walk, mainline), []);
  });
}

/** A run of one case of a file and a move to a newer mainline record, in the order `readFirst` says: each case is the last run's that ran it, and an edit selects by it. */
export async function partOfAFileThenMoved(readFirst: boolean): Promise<void> {
  const [pays, refunds] = [`${A} > pays`, `${A} > refunds`];
  await walking(effects(), { [pays]: ['first'], [refunds]: ['first'] }, async (walk) => {
    await runTests(walk, [pays, refunds]);
    await writeOwnLayer(walk.coverageFile, { pinned: { mainline: 'main', commit: walk.head }, ran: [] });
    const next = await commit(walk, effects({ note: true }), 'the mainline moves on');
    const mainline = mainlineOf(walk, { [pays]: ['second'], [refunds]: ['second'] });
    await runTests(mainline, [pays, refunds]);
    const here = await commit(walk, walk.text, 'work of this checkout');
    if (readFirst) await movedOnto(walk, mainline, next);
    await runTests(walk, [pays], { partial: true });
    if (!readFirst) await movedOnto(walk, mainline, next);
    check(walk, 'whose run each case is read from', await readFrom(walk), {
      [pays]: { entered: ['top', 'outer', 'first'], at: [here] }, [refunds]: { entered: ['top', 'outer', 'second'], at: [next] },
    });
    check(walk, 'an edit only the newer mainline saw the file enter', await selected(walk, touching(walk.text, 'second')), [A]);
  });
}
