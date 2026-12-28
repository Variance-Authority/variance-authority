/**
 * The selection a run asks for through its environment.
 *
 * `VARIANCE_AUTHORITY_SINCE` turns selection on and is `--since`; set and
 * empty, it has no fallback base. Beside it, `_AT_DISTANCE` and
 * `_RAN_AT` are `--at-distance` and `--ran-at`, the last only beside
 * a base that is not empty, and `_GRAIN=case` also skips the cases of a kept
 * file that ran none of the change. `_BUDGET` is a ceiling, in seconds of
 * recorded test time, that the selection is cut to: the edit loop's, never a gate's.
 * `_READING` names the reading the run's plan made (`variance shards --hand`):
 * every shard cuts that one, and none reads the change from git again.
 *
 * The reading is `selectSuite` from `@variance-authority/cli`, the function
 * `variance select` prints. It parses the execution journal through
 * `@variance-authority/distill`, which depends on this package, so it is not
 * imported here: it is resolved from the configuration's directory when the run
 * first asks, and a configuration that loads with neither variable set costs
 * nothing it did not cost before.
 */

// compass: variance-authority.reach

import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { recordedTimes } from '../recorded-durations.js';
import { AGENT_DIFF } from './agent-diff.js';
import { distanceRange } from './at-distance.js';
import { readsHanded } from './nearest-record.js';
import { notingRead } from './record-base.js';
import type { SuiteSelection, SuiteTimes } from './suite-selection.js';

/** Where the selection is read: the checkout, whose record, and where the cli is installed. */
export interface SelectionRequest {
  readonly root: string;
  readonly suite?: string;
  /**
   * The directory the run's configuration is in, which is where the project
   * installs the cli: a package can hold it as its own devDependency under an
   * isolated install or Plug'n'Play, where the checkout's top does not resolve
   * it. The checkout when absent.
   */
  readonly from?: string;
  /** Whether to read the record under the checkout's own, asked when the record is read. */
  readonly beneath?: () => boolean;
}

/** What a runner's seam says of its run; which record that run reads is decided here, for every runner. */
export interface RunRequest extends Omit<SelectionRequest, 'beneath'> {
  /** Whether the run is one shard, asked when the record is read: a runner resolves its shard after its configuration loads. */
  readonly sharded: () => boolean;
}

/**
 * The record a run reads. A shard handed one reads it, never what this shard
 * or an earlier wave of it ran, so every shard and wave select and place from
 * the same record. Any other run reads the checkout's own.
 */
function readingRecord({ sharded, ...request }: RunRequest, landing: () => string): SelectionRequest {
  return { ...request, beneath: () => readsHanded(sharded(), request.root, landing()) };
}

/** What `@variance-authority/cli` is asked for; its own types stay on its side of the cycle. */
interface Selector {
  selectSuite: ((request: {
    readonly root: string;
    readonly since?: string;
    readonly diff?: string;
    readonly verifyDiff?: 'agent';
    readonly suite?: string;
    readonly atDistance?: { readonly from: number; readonly to: number; readonly by?: 'environment' };
    /** Absent from a cli older than placing a shard's waves as one. */
    readonly placeAtDistance?: { readonly from: number; readonly to: number };
    readonly grain?: 'case';
    readonly beneath?: boolean;
    /** Ignored by a cli older than `selectSuite` taking it, which selects as without it. */
    readonly ranAt?: string;
    /** Ignored by a cli older than the budget, which runs the whole selection. */
    readonly budget?: number;
    /** Repository-relative files collected by Vitest or node:test before budget admission. */
    readonly collected?: readonly string[];
    /** The reading the run's plan made, by path, cut here instead of read from git again (#2828). */
    readonly reading?: string;
  }) => Promise<SuiteSelection>) & { readonly acceptsAgentDiff?: true };
  /** Absent from a cli older than placement by time. */
  suiteTimes?(request: { readonly root: string; readonly suite?: string; readonly beneath?: boolean; readonly fetch?: 'never' }): Promise<SuiteTimes>;
  /** Absent from a cli older than ordering by distance. */
  changeStart?(request: { readonly root: string; readonly commit: string }): Promise<string | undefined>;
}

const CLI = '@variance-authority/cli';

let toldDistance = false;

/** Vitest and node:test supply the full collection. Without it the budget prices known tests. */
export type ReadSelection = (collected?: readonly string[]) => Promise<SuiteSelection>;

/**
 * What the run is handed, or `undefined` when the environment asks for no
 * selection. A distance that is not a range throws while the configuration
 * loads, so a typo fails the run rather than running another leg.
 */
export function selectionFrom(
  env: NodeJS.ProcessEnv,
  request: SelectionRequest,
  say: (line: string) => void = (line) => process.stderr.write(`${line}\n`),
): ReadSelection | undefined {
  const since = env['VARIANCE_AUTHORITY_SINCE'];
  const distance = env['VARIANCE_AUTHORITY_AT_DISTANCE'];
  const agentDiff = env[AGENT_DIFF];
  if (since === undefined) {
    if (agentDiff !== undefined) say('variance-authority: VARIANCE_AUTHORITY_DIFF needs VARIANCE_AUTHORITY_SINCE set to its base commit');
    if (distance !== undefined && !toldDistance) {
      say('variance-authority: VARIANCE_AUTHORITY_AT_DISTANCE is read beside VARIANCE_AUTHORITY_SINCE, which is not set, so every file runs');
    }
    toldDistance ||= distance !== undefined;
    return undefined;
  }
  const grain = env['VARIANCE_AUTHORITY_GRAIN'];
  if (grain !== undefined && grain !== 'file' && grain !== 'case') {
    throw new Error(`VARIANCE_AUTHORITY_GRAIN=${grain} is not a grain: write \`case\` to skip the cases a change did not reach, or \`file\``);
  }
  const ranAt = env['VARIANCE_AUTHORITY_RAN_AT'];
  if (ranAt !== undefined && ranAt !== '' && since === '') {
    throw new Error(`VARIANCE_AUTHORITY_RAN_AT=${ranAt} names the pull request a merge queue merged onto VARIANCE_AUTHORITY_SINCE, which is empty: set it to the base the queue merged onto`);
  }
  const leg = distance === undefined ? undefined : distanceRange(distance);
  if (distance !== undefined && leg === undefined) {
    throw new Error(
      `VARIANCE_AUTHORITY_AT_DISTANCE=${distance} is not a range of hop counts: ` +
        'write `0-2` for everything within two imports, `2` for exactly two, or `3-` for the rest',
    );
  }
  // Set and empty, as a script's `${VARIANCE_AUTHORITY_BUDGET:-}` leaves it, asks for none.
  const budgeted = env['VARIANCE_AUTHORITY_BUDGET'];
  const budget = budgeted === undefined || budgeted === '' ? undefined : Number(budgeted);
  if (budget !== undefined && !(Number.isFinite(budget) && budget > 0)) {
    throw new Error(`VARIANCE_AUTHORITY_BUDGET=${budgeted} is not a number of seconds above 0: write \`15\` to run what fits in 15 s of recorded test time`);
  }
  // The hops of every wave the shard runs, which each wave places as one; read only beside a distance.
  // Every shard of a run cuts the one reading its plan made, so none reads the change apart from its siblings.
  const reading = handedReadingFile(env);
  if (agentDiff !== undefined && (reading !== undefined || (ranAt !== undefined && ranAt !== ''))) {
    throw new Error('VARIANCE_AUTHORITY_DIFF cannot be combined with VARIANCE_AUTHORITY_READING or VARIANCE_AUTHORITY_RAN_AT');
  }
  const placing = env['VARIANCE_AUTHORITY_PLACE_AT_DISTANCE'];
  const span = placing === undefined ? undefined : distanceRange(placing);
  if (placing !== undefined && span === undefined) {
    throw new Error(
      `VARIANCE_AUTHORITY_PLACE_AT_DISTANCE=${placing} is not a range of hop counts: ` +
        'write the hops of every wave the shard runs, such as `0-` for a near and a far wave',
    );
  }
  return async (collected) => {
    const { selectSuite } = await selector(request.from ?? request.root);
    if (agentDiff !== undefined && selectSuite.acceptsAgentDiff !== true) {
      return { whole: new Set<string>(), skip: new Set<string>(), declined: 'the installed CLI does not support agent patches', notes: [] };
    }
    return selectSuite({
      root: request.root,
      ...(since === '' ? {} : { since }),
      ...(agentDiff === undefined ? {} : { diff: agentDiff, verifyDiff: 'agent' }),
      ...(request.suite === undefined ? {} : { suite: request.suite }),
      ...(leg === undefined ? {} : { atDistance: { ...leg, by: 'environment' } }),
      ...(leg === undefined || span === undefined ? {} : { placeAtDistance: span }),
      ...(grain === 'case' ? { grain } : {}),
      ...(request.beneath?.() === true ? { beneath: true } : {}),
      ...(ranAt === undefined || ranAt === '' ? {} : { ranAt }),
      ...(budget === undefined ? {} : { budget, ...(collected === undefined ? {} : { collected }) }),
      ...(reading === undefined ? {} : { reading }),
    });
  };
}

/**
 * The selection a run asks for: the one it was handed, else the environment's,
 * noted against the record the run lands in, which names the record it read.
 * `landing` is asked only when a selection is: a run that asks for none
 * need not say where it lands. `undefined` when it asks for none.
 */
export function askedSelection(
  handed: (() => Promise<SuiteSelection>) | undefined,
  landing: () => string,
  request: RunRequest,
  env: NodeJS.ProcessEnv = process.env,
  say?: (line: string) => void,
): ReadSelection | undefined {
  const asked = handed === undefined ? selectionFrom(env, readingRecord(request, landing), say) : () => handed();
  return asked && notingRead(landing(), asked);
}

/**
 * The suite's recorded times, read the first time a run under `--shard` asks.
 * A record named by file is read where it is; a suite's is read by the cli,
 * from where `variance select` reads it, this checkout's or the mainline's.
 *
 * An absence every shard sees alike is a reason rather than a failure — nothing
 * recorded, or a cli the configuration does not resolve or that predates the
 * times — and the shard is placed by file count, its line saying why. A read
 * that failed throws: another shard's may have answered, and the two would
 * place different files.
 */
export function timesFrom(request: SelectionRequest & { readonly recording?: string; readonly fetch?: 'never' }): () => Promise<SuiteTimes> {
  return async () => {
    const from = request.from ?? request.root;
    try {
      if (request.recording !== undefined) return recordedTimes(request.recording);
      const cli = await installed(from);
      if (cli?.suiteTimes === undefined) {
        const why = cli === undefined ? `which ${from} does not resolve` : 'and the one installed predates them';
        return { unread: `the times are read by ${CLI}, ${why}` };
      }
      return await cli.suiteTimes({
        root: request.root,
        ...(request.suite === undefined ? {} : { suite: request.suite }),
        ...(request.beneath?.() === true ? { beneath: true } : {}),
        ...(request.fetch === undefined ? {} : { fetch: request.fetch }),
      });
    } catch (error) {
      throw new Error(
        'variance-authority: the times this shard is placed by could not be read, and a shard placed without them ' +
          `may take files another shard takes: ${error instanceof Error ? error.message : String(error)}`,
        { cause: error },
      );
    }
  };
}

/**
 * The reading the run's plan made, by path, where one was handed
 * (`VARIANCE_AUTHORITY_READING`); empty is none. A shard cuts its selection
 * from it, and orders its files by the distances it holds.
 */
export function handedReadingFile(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env['VARIANCE_AUTHORITY_READING'] || undefined;
}

/**
 * Refuse one shard of a run that selects from the environment with no reading
 * handed to it. Each shard would read the change for itself, and two reads can
 * differ, so a selected file could be placed in no shard while every shard
 * passes. A `selection` the caller made reads nothing from the environment, and
 * is let through. A runner's seam calls this only where the run asked for a shard.
 */
export function refuseUnhandedShard(selection: (() => Promise<SuiteSelection>) | undefined, env: NodeJS.ProcessEnv = process.env): void {
  if (selection !== undefined || env['VARIANCE_AUTHORITY_SINCE'] === undefined || handedReadingFile(env) !== undefined) return;
  throw new Error(
    'variance-authority: VARIANCE_AUTHORITY_SINCE selects under --shard, and VARIANCE_AUTHORITY_READING names no reading, ' +
      'so each shard would read the change for itself and a selected file could run in none of them: ' +
      'write the reading once with `variance shards --since <ref> --hand <file>`, and set VARIANCE_AUTHORITY_READING to that file in every shard',
  );
}

/** The cli `from` resolves, or nothing when it resolves none. */
export async function installed(from: string): Promise<Selector | undefined> {
  let entry: string;
  try {
    entry = createRequire(resolve(from, 'package.json')).resolve(CLI);
  } catch {
    return undefined;
  }
  return (await import(pathToFileURL(entry).href)) as Selector;
}

/** `@variance-authority/cli` as the project installed it, or a refusal that names it. */
async function selector(from: string): Promise<Selector> {
  const cli = await installed(from);
  if (cli === undefined) {
    throw new Error(
      `VARIANCE_AUTHORITY_SINCE is set, and the selection is read by ${CLI}, which ${from} does not resolve: ` +
        `add it to the project's devDependencies, or unset the variable to run every file`,
    );
  }
  return cli;
}

/**
 * The times a run landing in `landing` places its shard by, noted against that
 * record as its selection is, so the shard's record names the record it read.
 * A record the caller named by file is the one the run lands in, so its times
 * are read there; a suite's are read where `variance select` reads its record.
 */
export function landingTimes(
  landing: string,
  request: RunRequest & { readonly byFile: boolean },
): () => Promise<SuiteTimes> {
  const { byFile, ...asked } = request;
  return notingRead(landing, timesFrom({ ...readingRecord(asked, () => landing), ...(byFile ? { recording: landing } : {}) }), 'placement');
}

/**
 * The times a run that takes no shard orders its files by, from what this
 * machine holds. They decide no file, so nothing is fetched for them, the run's
 * record does not name them, and a read that fails leaves the runner's order.
 */
export function orderingTimes(
  landing: string,
  request: SelectionRequest & { readonly byFile: boolean },
): () => Promise<SuiteTimes> {
  const { byFile, ...asked } = request;
  const times = timesFrom({ ...asked, fetch: 'never', ...(byFile ? { recording: landing } : {}) });
  return () => times().catch((error: unknown) => ({ unread: error instanceof Error ? error.message : String(error) }));
}
