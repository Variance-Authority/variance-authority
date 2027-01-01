/**
 * What a run narrows by, resolved: the refs it was given, the diff, files and
 * install behind each, and where the recorded index stands.
 *
 * Split from `since.ts`, which answers each of those questions alone. This asks
 * them together for one run, once per ref, so the file list, the install and
 * the hunks a ref names are all measured from the point that ref resolves to.
 */

import type { Relations } from '@variance-authority/core/relate';
import { installDiff, type InstallDiff } from './installed.js';
import type { MovedExports } from './reach.js';
import { changedSince, diffPoint, diffSince, directorySince, indexPosition, movedSince } from './since.js';

/** What a run was asked to narrow by, before any of it has been resolved. */
export interface NarrowingRequest {
  /** `--since <ref>`. */
  readonly since?: string;
  /** `--against <ref>`. */
  readonly against?: string;
  /** `--suite <name>`: whose record's commit the diff is measured from. */
  readonly suite?: string;
}

/**
 * Resolve every ref a run was given, and where the recorded index stands.
 *
 * `index` is read whether or not the run narrows: its commit is what the
 * journal's line ranges are measured from, and a report can say what `--since`
 * would have cost. `graph` reads the file graph for the changed files, once. A
 * run that reads none passes none, and then `--since` does not imply `--against`.
 */
export async function narrowingFor(
  request: NarrowingRequest,
  dirs: readonly string[],
  graph?: (changed: readonly string[]) => Promise<Relations>,
): Promise<{
  readonly since?: {
    readonly ref: string;
    readonly changed: readonly string[];
    readonly install?: InstallDiff;
    readonly movedExports?: MovedExports;
    readonly diff?: string;
  };
  readonly against?: {
    readonly ref: string;
    readonly changed: readonly string[];
    readonly directory?: string;
    readonly install?: InstallDiff;
    readonly movedExports?: MovedExports;
  };
  readonly index?: { readonly commit: string; readonly changed: number };
}> {
  const index = await indexPosition(process.cwd(), dirs, request.suite);
  const diff =
    request.since === undefined ? undefined : await diffSince(request.since, dirs, index?.commit);
  // The install is read at the same point the file list is measured from. A
  // diff of files against the merge base beside a diff of packages against
  // anything else would report bumps nobody made every time `main` moved.
  const changed = request.since === undefined ? undefined : await changedSince(request.since, dirs);
  // The changed files are read at that point too, from both texts.
  const point = request.since === undefined ? undefined : await diffPoint(request.since, dirs);
  const installed = changed === undefined ? undefined : await installDiff(point, changed);
  // A run that reads the graph and named one ref is explained by the diff that narrowed it.
  const againstRef = request.against ?? (graph !== undefined ? request.since : undefined);
  const changedAgainst =
    againstRef === undefined || againstRef === request.since ? undefined : await changedSince(againstRef, dirs);
  const all = [...(changed ?? []), ...(changedAgainst ?? [])];
  const relations = all.length > 0 ? await graph?.(all) : undefined;
  const movedExports = changed === undefined ? undefined : await movedSince(point, changed, relations);
  const since =
    request.since === undefined || changed === undefined
      ? undefined
      : {
          ref: request.since,
          changed,
          ...(installed === undefined ? {} : { install: installed }),
          ...(movedExports === undefined ? {} : { movedExports }),
          ...(diff === undefined ? {} : { diff }),
        };
  const directory = againstRef === undefined ? undefined : await directorySince(dirs);
  const against =
    againstRef === undefined
      ? undefined
      : againstRef === since?.ref
        ? {
            ref: againstRef,
            changed: since.changed,
            ...(directory === undefined ? {} : { directory }),
            ...(installed === undefined ? {} : { install: installed }),
            ...(movedExports === undefined ? {} : { movedExports }),
          }
        : await (async () => {
            const changed = changedAgainst ?? [];
            // A second ref is a second install. Explaining a run by one diff's
            // packages while narrowing it by another's would put a bump in the
            // report that no selected subject was selected for.
            const at = await diffPoint(againstRef, dirs);
            const read = await installDiff(at, changed);
            const still = await movedSince(at, changed, relations);
            return {
              ref: againstRef,
              changed,
              ...(directory === undefined ? {} : { directory }),
              ...(read === undefined ? {} : { install: read }),
              ...(still === undefined ? {} : { movedExports: still }),
            };
          })();

  return {
    ...(since === undefined ? {} : { since }),
    ...(against === undefined ? {} : { against }),
    ...(index === undefined ? {} : { index }),
  };
}
