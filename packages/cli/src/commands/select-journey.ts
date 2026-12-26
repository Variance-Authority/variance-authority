/**
 * `variance select --execution <journey file>`: the selection read from a
 * journey file rather than from the recorded suite.
 */

import { readFile, realpath } from 'node:fs/promises';
import { OperatorError } from '../exit.js';
import { readExecutionFor } from './execution-input.js';
import { installDiff, installDiffOfPatch, patchPreimages, withoutManifests } from './installed.js';
import { beyondOf, compared, withWhole } from './select-beyond.js';
import { isJobSuite, journeySuite, restingOf } from './select-before.js';
import { unreachedInstall } from './select-groups.js';
import { suiteOf, type SuiteReading, type SuiteRequest } from './select-suite.js';
import { staleNote, type Held } from './select-fallback.js';
import { withEdits, type SelectInput } from './select.js';
import { diffPoint, diffSince } from './since.js';
import { indexUpToCheckout, relationsFor } from './source-graph.js';

/**
 * `--execution`: read a journey file against a change the caller hands in — a
 * patch, stdin, or what `--since` measures — since a journey names no commit.
 * Each changed line, read from both of its texts, goes to the regions
 * `variance covering --line` names for it, and only the cases that entered them
 * run. A list of paths is refused: only the import graph, `reach`, answers it.
 * The lockfile is read as an install, walked back to every file importing what
 * moved. Each reading goes through `fall`, which the imports answer when the record cannot.
 */
export async function journeyReading(
  request: SuiteRequest & { readonly execution: string },
  fall: (input: SelectInput, held?: Held) => Promise<SuiteReading> = async (input) => suiteOf(input, request.atDistance),
): Promise<SuiteReading> {
  const { changedLines, withEveryReading } = await import('@variance-authority/sense/change');
  const { declaredSuites } = await import('@variance-authority/sense/suites');
  const {
    readJourneyChange,
    selectJourneyFile,
    narrowByJourneys,
  } = await import('@variance-authority/sense/selection');
  const { unmeasuredOf } = await import('@variance-authority/sense/narrowing');
  const given = isHanded(request);
  if (!given && request.since === undefined) {
    throw new OperatorError(
      'a journey file names no commit, so the change has to be given: pass `--diff <patch>` ' +
        '(`-` reads stdin) or `--since <ref>`',
    );
  }
  const from = request.since ?? 'HEAD';
  // The diff is named from `cwd`, as the relations and the preimages below are, and git spells it through symlinks.
  const here = await realpath(request.root).catch(() => request.root);
  const text = given ? await handedChange(request) : await diffSince(from, [], undefined, { cwd: here });
  if (text === undefined) {
    return fall({ at: request.execution, given: true, ground: { kind: 'no-diff', from } });
  }
  if (!/^diff --git /mu.test(text) && /^@@ /mu.test(text)) {
    throw new OperatorError(
      '`--execution` reads the lines a change moved from the blobs `git diff` names on its `index` ' +
        `line, and the patch handed in is a plain unified diff, starting \`${text.trimStart().split('\n')[0] ?? ''}\`, ` +
        'which names none. Hand in `git diff` of the change, committed or in the working tree.',
    );
  }
  if (!/^diff --git /mu.test(text)) {
    throw new OperatorError(
      `\`--execution\` selects by changed lines, and the change handed in is a list of paths, ` +
        `starting \`${text.trimStart().split('\n')[0] ?? ''}\`. Hand in the patch — \`git diff\`, ` +
        'not `git diff --name-only`. A list of paths can only be answered by the import graph, ' +
        'and that is `variance reach`.',
    );
  }
  const installed = given
    ? await installDiffOfPatch(text, here)
    : await installDiff(await diffPoint(from, [], here), [...changedLines(text).keys()]);
  const stale = request.relations === undefined ? await indexUpToCheckout(request.root, false, !request.noGit) : undefined;
  // An install whose reach is not known is named, and the lines are answered without it; only a job has nothing else to ask.
  const uncompared = unreachedInstall(installed, stale);
  if (uncompared !== undefined && await isJobSuite(here, request.suite)) {
    return fall({ at: request.execution, given: true, ground: { kind: 'no-install', whole: uncompared } }, { changed: [...changedLines(text).keys()] });
  }
  const relations = request.relations ?? await relationsFor(request.root, ['.'], [], [], request.noGit, [...changedLines(text).keys()]);
  // A bump or a moved manifest is the files it changed, changed whole.
  const beyond = beyondOf(uncompared === undefined ? relations : undefined, installed);
  const changed = changedLines(withWhole(text, beyond.files));
  // What the suite rests on, moved by the patch or the install, runs the whole suite.
  const suite = await journeySuite(here, request.suite);
  const declared = declaredSuites(here)?.find((one) => one.name === suite);
  const { whole, ...rest } = await restingOf(here, suite, [...changed.keys()], declared?.ignore);
  const base = { at: request.execution, given: true, ...rest };
  if (whole !== undefined) return fall(withEdits({ ...base, ground: { kind: 'before', whole: whole.says, rests: whole.rests } }, [...changed.keys()]));
  const preimages = await patchPreimages(text, request.root);
  const { read, readings } = readJourneyChange(text, (file) => preimages.get(file), {
    root: request.root,
    relations,
  });
  const unmeasured = unmeasuredOf(declared);
  const recordAlone = {
    read,
    ...(unmeasured === undefined ? {} : { unmeasured }),
    ...(declared?.ignore === undefined ? {} : { ignore: declared.ignore }),
  };
  const options = { ...recordAlone, relations };
  const manifests = uncompared === undefined ? compared(installed)?.manifests ?? [] : [];
  const narrowing = await selectJourneyFile(request.execution, changed, options)
    ?? narrowByJourneys((await readExecutionFor(request.execution, changed)).index, changed, options);
  const unread = [...withoutManifests(narrowing.unread, manifests), ...beyond.unplaced].sort();
  const every = withEveryReading({ ...narrowing, unread, readings }, changed.keys());
  const standing = [...(uncompared === undefined ? [] : [`${uncompared}, so no test was selected for it`]), ...staleNote(stale, stale === undefined ? [] : withoutManifests((await selectJourneyFile(request.execution, changed, recordAlone)
    ?? narrowByJourneys((await readExecutionFor(request.execution, changed)).index, changed, recordAlone)).unread, manifests))];
  return fall({ ...base, ...(standing.length === 0 ? {} : { standing }), ground: { kind: 'read', narrowing: every } }, { changed: [...changed.keys()], relations });
}

/** Whether the change is handed in, as `change` text or as the `--diff` patch, rather than measured. */
export function isHanded(request: Pick<SuiteRequest, 'diff' | 'change'>): boolean {
  return request.change !== undefined || request.diff !== undefined;
}

/** The change handed in: the `change` text, or the `--diff` patch read. */
export async function handedChange(request: Pick<SuiteRequest, 'diff' | 'change'>): Promise<string> {
  return request.change ?? await handedDiff(request.diff!);
}

/** A patch handed in by `--diff`: a file, or `-` for stdin. */
export async function handedDiff(diff: string): Promise<string> {
  return diff === '-' ? await stdin() : await readFile(diff, 'utf8');
}

async function stdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf8');
}
