// compass: variance-authority.reach
/**
 * Which mainline this checkout reads: {@link selectMainline}.
 *
 * The selection needs the share's config and git, which only the CLI has, and
 * the rule that turns another mainline's record away is `lastFetchedMainline`'s,
 * below it. A read that works the selection out hands it to that rule.
 */

import { stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { gitReading } from '@variance-authority/sense/checkout';
import type { DeclaredSuite } from '@variance-authority/sense/suites';
import type { RecordOrigin } from '@variance-authority/sense/mainline';
import type { RootConfig } from '@variance-authority/sense/record-location';
import { parseShare } from '../config-share.js';
import { ConfigError } from '../config-error.js';
import { OperatorError } from '../exit.js';
import { mainlineRef, readerMainline, shareRemote, type Env, type ReaderMainline } from '../share-lines.js';

/**
 * The root config's `share`, where a suite declared beside it is published.
 *
 * Read from the root file because that is where the suites are declared: the
 * CLI refuses a suite given to a share in a file with no `share` section.
 */
export function rootShare(config: RootConfig | undefined) {
  const value = config?.value['share'];
  if (config === undefined || value === undefined) return undefined;
  return parseShare(value, { source: config.file, baseDir: dirname(config.file) });
}

/** What {@link selectMainline} worked out, and the share and cache it asked. */
export interface MainlineSelection {
  readonly share: ReturnType<typeof rootShare>;
  readonly cacheRoot: string;
  /** The mainline chosen, with `HEAD`'s merge base with it. Absent when none could be. */
  readonly named?: Exclude<ReaderMainline, { missing: unknown }>;
}

/**
 * The mainline selected for this checkout. `unconfigured` is a share section
 * that does not parse. An unset token is not one of these: it is read when the
 * share is asked, and arrives as that share's miss.
 */
export async function selectMainline(
  root: string,
  here: { readonly env?: Env; readonly cacheRoot?: string } = {},
): Promise<MainlineSelection | { readonly unconfigured: string }> {
  const { rootConfig } = await import('@variance-authority/sense/record-location');
  const { cacheRootFor } = await import('@variance-authority/sense/cache-root');
  let share: ReturnType<typeof rootShare>;
  try {
    share = rootShare(rootConfig(root));
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    return { unconfigured: error.message };
  }
  const cacheRoot = here.cacheRoot ?? cacheRootFor(root);
  const chosen = await readerMainline(share === undefined ? {} : { share }, here.env ?? process.env, root);
  const named = 'missing' in chosen ? undefined : chosen;
  return { share, cacheRoot, ...(named === undefined ? {} : { named }) };
}

/** The commit a record taken at `commit` shares with the mainline this checkout left at `base`. Throws where git cannot say. */
export async function sharedWithMainline(root: string, commit: string, base: string): Promise<string> {
  return (await gitReading(root, ['merge-base', commit, base])).trim();
}

/** The tracking ref of the mainline `name` under `share`, and the remote it tracks. */
function tracked(share: MainlineSelection['share'], name: string): { readonly ref: string; readonly remote: string } {
  const config = share === undefined ? undefined : { share };
  return { ref: mainlineRef(config, name), remote: shareRemote(config) };
}

/** The selected mainline's tracking ref, as git reads it and as a person names it, and the remote it tracks, with `HEAD`'s merge base where there is one; or why none is read. */
export type MainlineRead = { readonly unread: string } | { readonly ref: string; readonly remote: string; readonly spoken: string; readonly base?: string };

/** Said on a page without the parser's reason, which quotes the value as written: it can hold a credential, and a page is passed on. */
export const SHARE_UNPARSED = { unread: 'the share section of the configuration does not parse; `variance doctor` says why' };

/** What `selected` gives a read that says on its page why it has nothing. */
export function mainlineRead(selected: MainlineSelection | { readonly unconfigured: string }): MainlineRead {
  if ('unconfigured' in selected) return SHARE_UNPARSED;
  if (selected.named === undefined) return { unread: 'no mainline could be chosen for this checkout' };
  const { name, base } = selected.named;
  const { ref, remote } = tracked(selected.share, name);
  return { ref, remote, spoken: ref.slice('refs/remotes/'.length), ...(base === undefined ? {} : { base }) };
}

/** The explicit command used when reading a suite's published record. */
export function shareFetchCommand(suite: string): string {
  return `variance share --suite ${suite}`;
}

/** A fetch can ask the share when its configuration and mainline have both resolved. */
export function selectedShareFetch(suite: string, selection: MainlineSelection): string | undefined {
  return selection.share === undefined || selection.named === undefined ? undefined : shareFetchCommand(suite);
}

/**
 * {@link selectMainline} for a read that goes to a fetched record without
 * `mainlineBase`: the mainline's name, to hand it. Nothing when none was chosen
 * or for a suite not given to the share. `null` for a share section that does
 * not parse, so nothing fetched answers, which that reader says where it asks
 * the share. `declared` is the suite as the caller resolved it.
 */
export async function selectedMainline(root: string, declared: DeclaredSuite | undefined): Promise<string | null | undefined> {
  return (await mainlineForRecord(root, declared)).selected;
}

async function mainlineForRecord(
  root: string, declared: DeclaredSuite | undefined,
): Promise<{ readonly selected: string | null | undefined; readonly fetchCommand?: string }> {
  if (declared?.carry !== 'share') return { selected: undefined };
  const mainline = await selectMainline(root);
  if ('unconfigured' in mainline) return { selected: null };
  const fetchCommand = selectedShareFetch(declared.name, mainline);
  return { selected: mainline.named?.name, ...(fetchCommand === undefined ? {} : { fetchCommand }) };
}

/**
 * The mainline this checkout's selection names — its tracking ref and the
 * remote it tracks — or a refusal saying why none is: a question measured from
 * it never reads a default one. `variance ask` and `variance serve` both hand it
 * to the source tools that measure from the mainline, so every surface reads
 * the same line.
 */
export async function measuredMainline(root: string): Promise<{ readonly ref: string; readonly remote: string }> {
  const selected = await selectMainline(root);
  if ('unconfigured' in selected) throw new OperatorError(`No mainline to measure from: the share section does not parse: ${selected.unconfigured}`);
  if (selected.named === undefined) throw new OperatorError('No mainline to measure from: none is configured, the remote names no head branch, and no CI event names a default one. Set `share.mainlines`, or run `git remote set-head origin --auto`.');
  return tracked(selected.share, selected.named.name);
}

/**
 * Whether the journal is on disk, distinguishing *missing* from *unreadable*.
 *
 * Anything other than ENOENT is handed on: a directory in its place, a
 * permission the operator lost, a mount that went away. Reporting those as "no
 * recording here" would be the one failure this whole subsystem is written to
 * refuse — a run that ignored a snapshot looking exactly like a run that never
 * had one.
 */
export async function recordHeld(file: string): Promise<boolean> {
  try {
    await stat(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException | undefined)?.code === 'ENOENT') return false;
    throw new OperatorError(
      `the recorded execution journal at ${file} could not be reached: ` +
        `${error instanceof Error ? error.message : String(error)}. A reader that treated ` +
        'this as "nothing recorded" would pass over a record it holds and look exactly like a clean answer.',
      { cause: error },
    );
  }
}

/**
 * The nearest record of `suite`, judged by the mainline selected for it. A
 * checkout's own record answers before anything fetched, so the selection, a
 * git process or two, is worked out only without one.
 */
export async function selectedRecord(root: string, suite: string | undefined, declared: DeclaredSuite | undefined): Promise<string> {
  return (await selectedRecordOf(root, suite, declared)).file;
}

/**
 * {@link selectedRecord}, its origin when a layer holds it, the command
 * to fetch a configured share, and the mainline `selected`, for a reader below
 * to find the same record by. A checkout's own record answers first.
 */
export async function selectedRecordOf(
  root: string,
  suite: string | undefined,
  declared: DeclaredSuite | undefined,
  options: { readonly beneath?: boolean } = {},
): Promise<{ readonly file: string; readonly origin?: RecordOrigin; readonly selected?: string | null; readonly fetchCommand?: string }> {
  const { testCoverageFile } = await import('@variance-authority/sense/record-location');
  const { readsHanded, nearestRecord } = await import('@variance-authority/sense/mainline');
  const own = testCoverageFile(root, { suite });
  const beneath = readsHanded(options.beneath === true, root, own);
  if (!beneath && (await recordHeld(own))) return { file: own, origin: 'own' };
  const { selected, fetchCommand } = await mainlineForRecord(root, declared);
  const nearest = nearestRecord(root, { suite, selected, beneath: options.beneath });
  const held = nearest.origin === 'own' ? { file: nearest.file } : nearest;
  return { ...held, ...(selected === undefined ? {} : { selected }), ...(fetchCommand === undefined ? {} : { fetchCommand }) };
}
