/**
 * What `variance select` answers for a walk's working tree when a test last ran
 * before the record's commit, or over texts no commit held. No patch is handed in:
 * a patch is read as the whole change, and where each test last ran is not
 * asked. The stands are read by the CLI, so the in-process reader calls the
 * built one and the other runs it cold.
 */

import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { BIN, cliEnv, commit, flagged, held, indexedByCli, owed, runTests, SUBJECT, touching, walking, type Walk } from './carry-contract.js';
import { A, B, check, effects, type Ask } from './carry-stories.js';

const command = (name: string): string => pathToFileURL(resolve(import.meta.dirname, `../../../../cli/dist/commands/${name}.js`)).href;

/** The part of `select-command.ts` {@link treeInProcess} calls. */
interface SelectCommand {
  selectOutput(request: { cwd: string; execution: string; format: 'json' }): Promise<{ readonly out: string }>;
}

/** The part of `index-command.ts` {@link treeInProcess} calls. */
interface IndexCommand {
  indexOutput(request: { cwd: string }): Promise<unknown>;
}

/** Asks `read` with the subject at `next` in the working tree, uncommitted; the test files it runs. */
async function withTree(walk: Walk, next: string, read: () => Promise<string>): Promise<readonly string[]> {
  await writeFile(resolve(walk.root, SUBJECT), next, 'utf8');
  try {
    const out = await read();
    walk.actions.push({ action: 'select from where each test last ran', next, out });
    return (JSON.parse(out) as { readonly selected: readonly { readonly test: string }[] }).selected.map(({ test }) => test).sort();
  } finally {
    await writeFile(resolve(walk.root, SUBJECT), walk.text, 'utf8');
  }
}

/** The selection for the tree holding `next`, asked in-process. */
export async function treeInProcess(walk: Walk, next: string): Promise<readonly string[]> {
  const { indexOutput } = await import(/* @vite-ignore */ command('index-command')) as IndexCommand;
  const { selectOutput } = await import(/* @vite-ignore */ command('select-command')) as SelectCommand;
  return await withTree(walk, next, async () => {
    await indexOutput({ cwd: walk.root });
    return (await selectOutput({ cwd: walk.root, execution: walk.coverageFile, format: 'json' })).out;
  });
}

/** {@link treeInProcess}, asked of the CLI in a process of its own that opens the record cold. */
export async function treeByCli(walk: Walk, next: string): Promise<readonly string[]> {
  await indexedByCli(walk);
  return await withTree(walk, next, async () => (await promisify(execFile)(process.execPath, [BIN, 'select', '--execution', walk.coverageFile, '--format', 'json'], {
    cwd: walk.root, env: cliEnv(walk), maxBuffer: 64 * 1024 * 1024,
  })).stdout);
}

/**
 * A full recording, and a run of A alone over an uncommitted edit inside the
 * second effect, asked of the tree as that run left it, of an edit beside it
 * and of the edit undone.
 *
 * The run is no evidence about a commit, so the commits' record stays as it
 * was: the same cases on each region, none flagged and none owed. A's pass
 * holds while no region it entered moves, so the edit is B's alone; an edit in
 * the first effect moves one, and the edit undone changes nothing.
 */
export async function ranOverAnEdit(ask: Ask): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B]);
    const recorded = await held(walk);
    const over = touching(walk.text, 'second');
    await runTests(walk, [A], { over });

    check(walk, 'the cases that ran each region', await held(walk), recorded);
    check(walk, 'the cases not known to have run it', await flagged(walk), {});
    check(walk, 'owed', await owed(walk), []);
    check(walk, 'the text A ran over', await ask(walk, over), [B]);
    check(walk, 'an edit in the first effect beside it', await ask(walk, touching(over, 'first')), [A, B]);
    check(walk, 'the edit undone', await ask(walk, walk.text), []);
  });
}

/**
 * A full recording, a run of both tests over an uncommitted edit inside the
 * first effect, a commit of that edit, and a run of B alone there.
 *
 * B's run at the second commit lays another text of the file, so the record
 * keeps no whole run of A there and A runs once more for the tree as committed.
 * The edit taken back is the text of A's run at the first commit, which
 * answers for that tree. B never entered the first effect
 * and ran at the second commit, so neither tree selects it. An edit to the
 * second effect on top of the commit is B's, and A still owes its run.
 */
export async function ranOverThenCommittedThenTakenBack(ask: Ask): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    const before = walk.text;
    const edited = touching(before, 'first');
    await runTests(walk, [A, B]);
    await runTests(walk, [A, B], { over: edited });
    await commit(walk, edited, 'the edit both ran over');
    await runTests(walk, [B]);

    check(walk, 'the edit as it was committed', await ask(walk, edited), [A]);
    check(walk, 'the edit taken back', await ask(walk, before), []);
    check(walk, 'an edit in the second effect', await ask(walk, touching(edited, 'second')), [A, B]);
  });
}

/**
 * The same history, with a run of part of A at the second commit in place of
 * B's whole one. A part never stands for the file: the run at a commit takes
 * A's pass over the edit away, and A's whole run is the first commit's, so A
 * runs for the tree as committed and not for the edit taken back.
 */
export async function ranOverThenCommittedThenRunInPart(ask: Ask): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    const before = walk.text;
    const edited = touching(before, 'first');
    await runTests(walk, [A, B]);
    await runTests(walk, [A, B], { over: edited });
    await commit(walk, edited, 'the edit both ran over');
    await runTests(walk, [A], { partial: true });

    check(walk, 'the edit as it was committed', await ask(walk, edited), [A]);
    check(walk, 'the edit taken back', await ask(walk, before), []);
  });
}
