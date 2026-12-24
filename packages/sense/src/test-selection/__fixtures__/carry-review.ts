/**
 * What `variance review` names of a walk's subject: each region it says the
 * change wrote, by the label that region's lines carry in the text at HEAD. A
 * region printed at another text's lines carries no label, or another's.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { BIN, cliEnv, commit, indexedByCli, namer, runElsewhere, runTests, SUBJECT, touching, walking, type Walk } from './carry-contract.js';
import { A, B, check, effects } from './carry-stories.js';

/** The part of a reviewed region this reads. */
interface Region {
  readonly kind: string;
  readonly startLine: number;
  readonly endLine: number;
  /** The cases that entered it, by their place in the answer's own list. */
  readonly called: readonly number[];
}

/** The test files of each region a review of the change since a commit names, by label. */
export type Reviewed = Readonly<Record<string, readonly string[]>>;

/** Asked of `variance review --since` in a process of its own that opens the record cold. */
export async function reviewedByCli(walk: Walk, since: string): Promise<Reviewed> {
  await indexedByCli(walk);
  const { stdout } = await promisify(execFile)(process.execPath, [BIN, 'review', '--since', since, '--format', 'json'], {
    cwd: walk.root, env: cliEnv(walk), maxBuffer: 64 * 1024 * 1024,
  });
  walk.actions.push({ action: 'review through the CLI', since, stdout });
  const { cases, files } = JSON.parse(stdout) as {
    readonly cases: readonly { readonly file: string }[];
    readonly files: readonly { readonly file: string; readonly regions?: readonly Region[] }[];
  };
  const named = namer(walk);
  const regions = files.find(({ file }) => file === SUBJECT)?.regions ?? [];
  return Object.fromEntries(regions.map((region) => [named(region), region.called.map((at) => cases[at]!.file).sort()]));
}

/**
 * A full recording, carried by a run of other tests, then a change no test ran
 * over: lines above everything, and an edit inside the second effect. That
 * effect is named with the two regions around it, each by the tests that ran
 * it, and the first effect, whose lines the change never wrote, is not.
 */
export async function linesAboveThenReviewed(reviewed: (walk: Walk, since: string) => Promise<Reviewed>): Promise<void> {
  await walking(effects(), { [A]: ['top', 'outer', 'first'], [B]: ['top', 'outer', 'second'] }, async (walk) => {
    await runTests(walk, [A, B]);
    await commit(walk, effects({ note: true }), 'a comment');
    await runElsewhere(walk);
    const base = walk.head;

    const above = `${'// a line above\n'.repeat(4)}${walk.text}`;
    await commit(walk, touching(above, 'second'), 'lines above, and an edit inside the second effect');
    check(walk, 'lines above and an edit in the second effect', await reviewed(walk, base), { top: [A, B], outer: [A, B], second: [B] });
  });
}
