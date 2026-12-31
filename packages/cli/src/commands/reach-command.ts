/**
 * The half of `variance reach` with a git process, a scan and a disk in it: it
 * takes the diff, scans the tree and says which changed paths are walked from.
 * [`reach.ts`](./reach.ts) holds the walk and its refusals.
 *
 * stdout is read by `xargs`, so it carries paths and only paths, and a reading
 * that cannot produce a list is an operator error rather than a short one: an
 * empty list is a green build over a change nobody looked at.
 *
 * Three kinds of changed path are left out of the walk and named on stderr: one
 * no reader opens and no edge names, one the diff deletes, and one whose edit
 * changed nothing that runs. A diff of nothing else refuses. A path no reader
 * opens that an edge does name, such as an imported `.json` or an Angular
 * component's template, is walked from whole.
 *
 * `--whole-files` skips the reading of what an edit changed, so `quiet` and
 * `exports` are absent from the JSON rather than empty.
 */

import { execFile } from 'node:child_process';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { idOf } from '@variance-authority/core/relate';
import { OperatorError } from '../exit.js';
import type { DiffPoint } from './installed.js';
import { affectedFiles, refused } from './reach.js';
import { listed, many } from './prose-counts.js';
import { indexUpToCheckout, relationsFor } from './source-graph.js';
import { changedSince, diffPoint, movedSince } from './since.js';

/** How the file list is written. `plain` is what a pipe wants. */
export type ReachFormat = 'plain' | 'json';

/** What `variance reach` was asked for, once the flags are off the command line. */
export interface ReachRequest {
  readonly cwd: string;
  /** `--since <ref>`: the ref the diff is taken against. Required; there is no default. */
  readonly since: string;
  readonly format: ReachFormat;
  /** `--whole-files`: walk from every changed file whole, without reading the edit. */
  readonly wholeFiles?: boolean;
  readonly noGit?: boolean;
}

/**
 * The two streams, kept apart by the caller that writes them.
 *
 * The same shape `select` returns, for the same reason and with more riding on
 * it: `out` is substituted into somebody's command line, so nothing that
 * explains the answer may reach it.
 */
export interface ReachOutput {
  /** Paths, and nothing else. */
  readonly out: string;
  /** Everything a person needs and no runner may parse. */
  readonly err: string;
}

/** A refusal to print a file list, for `reason`. */
function stops(reason: string): OperatorError {
  return new OperatorError(
    `${reason}. Rather than print a file list this cannot stand behind, \`reach\` stops ` +
      'here: a short list piped into a runner is a green build over a change nobody read.',
  );
}

/** Walk the file graph from a diff, and say what it reaches. */
export async function reachOutput(request: ReachRequest): Promise<ReachOutput> {
  const changed = await changedSince(request.since);
  if (changed.length === 0) {
    // A refusal, not an empty list: an empty run list reads as `run nothing`,
    // and a whole checkout would read as `run everything`; neither was asked.
    throw new OperatorError(`nothing has changed since \`${request.since}\`; there is nothing to walk from`);
  }

  // One it could not update is still walked, but no edit is read against it: it may lack what a new import loads.
  const older = await indexUpToCheckout(request.cwd, undefined, !request.noGit);
  const relations = await relationsFor(request.cwd, ['.'], [], [], request.noGit);
  const { READABLE } = await import('@variance-authority/sense/names');

  const point = await diffPoint(request.since);
  const deleted = point === undefined ? [] : await deletedAt(point);
  const gone = new Set(deleted);
  const present = changed.filter((file) => !gone.has(file));
  if (present.length === 0) {
    throw new OperatorError(
      `the diff since \`${request.since}\` deletes ${many(deleted.length, 'file')} and changes nothing that ` +
        `exists (${listed(deleted)}): a deleted file is in no graph, so there is nothing to walk from`,
    );
  }

  const readable = present.filter((file) => READABLE.has(suffixOf(file)));
  // A file no reader opens is in the graph only as what an edge names.
  const named = present.filter((file) => !readable.includes(file) && idOf(relations, 'file', file) !== undefined);
  const unread = present.filter((file) => !readable.includes(file) && !named.includes(file));
  const walked = [...readable, ...named];
  if (walked.length === 0) {
    // Refused here, where the files are still known: the walk is handed none
    // of them and would count the none. The count is git's, deletions in it.
    const is = (count: number) => (count === 1 ? 'is' : 'are');
    const which = deleted.length === 0
      ? `none of the ${many(unread.length, 'changed file')} is in a language this build reads (${listed(unread)})`
      : `of the ${many(unread.length + deleted.length, 'changed file')}, ${deleted.length} ${is(deleted.length)} deleted ` +
        `(${listed(deleted)}) and the other ${unread.length} ${is(unread.length)} in no language this build reads (${listed(unread)})`;
    throw stops(`${which}, so this diff says nothing about what it reaches`);
  }

  const movedExports = request.wholeFiles
    ? undefined
    : ((await movedSince(point, readable, older === undefined ? relations : undefined)) ?? new Map<string, readonly string[]>());
  const quiet = movedExports && readable.filter((file) => movedExports.get(file)?.length === 0);
  const reach = affectedFiles(relations, walked, ['.'], [], movedExports);
  if (refused(reach)) throw stops(reach.whole);

  const notes = [
    reach.how,
    ...(movedExports === undefined
      ? ['--whole-files: every changed file is walked from whole; no edit was read']
      : []),
    ...(unread.length === 0
      ? []
      : [
          `${unread.length} left out of the walk, in no language this build reads: ${listed(unread)}`,
        ]),
    ...(deleted.length === 0
      ? []
      : [
          `${deleted.length} deleted since \`${request.since}\`, and so in no graph; a file that imported one is reached ` +
            `through its own edit, or through the file its import resolves to now, and one that only matched it by a glob is not reached: ${listed(deleted)}`,
        ]),
  ];

  return {
    out:
      request.format === 'json'
        ? `${JSON.stringify(
            {
              since: request.since,
              changed: [...changed],
              unread,
              ...(movedExports === undefined
                ? {}
                : {
                    quiet,
                    exports: Object.fromEntries([...movedExports].filter(([, exports]) => exports.length > 0)),
                  }),
              seeded: reach.seeded,
              files: reach.files,
            },
            undefined,
            2,
          )}\n`
        : `${reach.files.join('\n')}\n`,
    err: `${notes.join('\n')}\n`,
  };
}

/**
 * The changed paths the diff deletes, in run coordinates, as git lists them
 * from the same merge base `changedSince` measured from, with the same reading
 * of renames: a renamed file is its new path, and is no deletion.
 *
 * A deleted file is not a gap in the scan: the tree the graph is read from no
 * longer holds it, so no scan could. What it reached lives in the files that
 * imported it, and each of those either changed with it, and seeds the walk,
 * or asks for the same path and lands on the file that replaced it, which the
 * walk reaches from the diff.
 */
// TODO: an unchanged importer whose relative request resolved to a deleted file
// and now resolves to nothing is not reached; that needs the base's edges. Nor is
// one whose `import.meta.glob` matched it, which `select` does reach.
export async function deletedAt(point: DiffPoint): Promise<readonly string[]> {
  let stdout: string;
  try {
    ({ stdout } = await promisify(execFile)(
      'git',
      ['-c', 'core.quotePath=false', 'diff', '--name-only', '-z', '--diff-filter=D', point.base],
      { cwd: point.repository, maxBuffer: 32 * 1024 * 1024 },
    ));
  } catch (error) {
    // Refused rather than read as no deletions: a deleted file missing from
    // this list is walked from as though it were still there.
    throw new OperatorError(
      `git could not list the files deleted since \`${point.base}\` in ${point.repository}: ${gitSaid(error)}`,
    );
  }
  const here = process.cwd();
  return stdout
    .split('\0')
    .filter((file) => file !== '')
    .map((file) => relative(here, join(point.repository, file)));
}

/** What git wrote to stderr when it failed, or the error's own message when it wrote nothing. */
export function gitSaid(error: unknown): string {
  const stderr = (error as { stderr?: unknown }).stderr;
  const said = typeof stderr === 'string' ? stderr.trim() : '';
  return said !== '' ? said : error instanceof Error ? error.message : String(error);
}

/** The whole suffix, in the spelling `languageOf` is keyed by. */
function suffixOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot);
}
