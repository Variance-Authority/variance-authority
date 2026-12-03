// compass: variance-authority.reach
/**
 * What one recorded test would not notice broken: each region it entered,
 * broken in the extreme — a function returns nothing, a branch, continuation
 * or handler is skipped — and served under a command that runs the test. That
 * is the extreme mutation of pseudo-tested code (Niedermayr, Juergens & Wagner,
 * CSED 2016; Descartes, ASE 2018): the record chooses the regions, so no
 * coverage pass runs first, and nothing is written to the checkout or its record.
 */

import type { StdioOptions } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { instrumentModeOf } from '../instrument/identity.js';
import type { Block } from '../instrument/index.js';
import type { WalkMode } from '../instrument/spliced.js';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { testsRan } from '../journeys.js';
import type { NativeJourneyCase, NativeRanRegion } from '../native-journeys.js';
import { CACHE_VARIABLE, configuredCacheRoot } from '../test-selection/cache-layers.js';
import { caseSectionsAt } from '../test-selection/case-record.js';
import { regionKey, sourceCut } from '../test-selection/coverage-rows.js';
import { askCoverageFile } from '../test-selection/coverage-file.js';
import { decodeExecutionTests } from '../test-selection/execution-format.js';
import { BLOCK_KINDS } from '../test-selection/format-layout.js';
import type { TestCoverageView } from '../test-selection/format-view.js';
import type { CoverageBlock } from '../test-selection/index.js';
import { findModules } from '../test-selection/lookup.js';
import { breakText } from './break-text.js';
import { type ExtremePolicy, type RunEnd } from './extreme-policy.js';
import { servedRun } from './serve-base.js';

/** One region the asked test entered. */
export interface ExtremeRegion {
  readonly file: string;
  readonly kind: string;
  /** Where the region stands in the file now when it was broken, and where the record places it when it was not. */
  readonly line: number;
  readonly end: number;
  readonly function?: string;
  /** How many other tests entered it. */
  readonly others: number;
}

/** A region the ask did not break, and why. */
export interface Unbroken {
  readonly region: ExtremeRegion;
  readonly reason: string;
}

/** What the asked test did under each break. */
export interface ExtremeAnswer {
  readonly test: NativeJourneyCase;
  /** Broken, and the run's own record has the test finish after it entered the broken region. */
  readonly survived: readonly ExtremeRegion[];
  /** Broken, and the run's own record has the test stop. */
  readonly noticed: readonly ExtremeRegion[];
  /** Broken, and the run's own record has the test finish without entering the broken region: it passed a break it never met. */
  readonly notReached: readonly ExtremeRegion[];
  /** Broken, and the command was still running at its deadline, so it was stopped: neither a pass nor a failure. */
  readonly hung: readonly ExtremeRegion[];
  /** Broken and run, and the run's own record does not say how the test ended. */
  readonly unjudged: readonly Unbroken[];
  readonly unbroken: readonly Unbroken[];
  /** How many more regions the test entered once the cap of breaks was run, which were not tried. */
  readonly pastCap: number;
}

/** Why an ask could not answer. */
export interface ExtremeRefusal {
  readonly refused: string;
}

/** The test to ask about, and the command that runs it. */
export interface ExtremeAsk {
  /** The checkout the record is kept for, and the files' root. */
  readonly root: string;
  /** The test file that declares the test, and the test's name, as `testsRan` takes them. */
  readonly file: string;
  readonly name?: string;
  /** The command that runs the asked test, started in `cwd`. */
  readonly command: readonly [string, ...string[]];
  readonly cwd: string;
  /** How many breaks to run, fewest other tests first. */
  readonly limit: number;
  /** Which regions are broken, how long a run may take and what its end says. */
  readonly policy: ExtremePolicy;
}

/** A region as its recording names it: the probes it was cut by, and the identity of the block it was entered as. */
export interface Asked {
  readonly region: ExtremeRegion;
  readonly mode: WalkMode | undefined;
  /** The recorded block's {@link regionKey} and digest; undefined when the recording holds no one block at the region's lines. */
  readonly identity: { readonly key: string; readonly digest: string } | undefined;
}

/**
 * Break each region the asked test entered, fewest other tests first, and
 * run the command under each break. Refused when the record names no such
 * test, or more than one suite recorded it; when the checkout's
 * configuration names a cache root the command's runs would record into;
 * when the command cannot start; and when it fails with nothing broken.
 */
export async function extremeBreaks({ root, file, name, command, cwd, limit, policy }: ExtremeAsk): Promise<ExtremeAnswer | ExtremeRefusal> {
  const asked = enteredRegions(root, file, name, policy.broken);
  if ('refused' in asked) return asked;
  const unsafe = refusedBeforeRuns(root);
  if (unsafe !== undefined) return unsafe;
  const scratch = await mkdtemp(join(tmpdir(), 'variance-extreme-'));
  try {
    const ran = runIn(scratch, command, cwd);
    const base = await baselineOf(ran, root, file, [asked.test], command, policy);
    if ('refused' in base) return base;
    const [unbrokenEnd] = base.stopped;
    if (unbrokenEnd === undefined) return { refused: `the command leaves no record of how the test ended (exit ${base.exit}), so no break can be judged: run the test with a command that records it, such as the runner under \`variance\`` };
    if (unbrokenEnd) return { refused: `the test stops with nothing broken (the command exits ${base.exit}), so no break can be told apart from it: run it alone to see why` };
    const { deadline } = base;
    const survived: ExtremeRegion[] = [];
    const noticed: ExtremeRegion[] = [];
    const notReached: ExtremeRegion[] = [];
    const hung: ExtremeRegion[] = [];
    const unjudged: Unbroken[] = [];
    const unbroken: Unbroken[] = [];
    const cuts = new Map<string, Cut | undefined>();
    let tried = 0;
    let pastCap = 0;
    for (const { region, mode, identity } of asked.regions) {
      if (tried >= limit) {
        pastCap += 1;
        continue;
      }
      const reason = (why: string): void => void unbroken.push({ region, reason: why });
      if (mode === undefined) {
        reason('its recording was made by probes this build does not cut, so no region of the file can be matched to it');
        continue;
      }
      if (identity === undefined) {
        reason('its recording holds no one region at its lines, so which to break cannot be told');
        continue;
      }
      const key = `${mode}\0${region.file}`;
      if (!cuts.has(key)) cuts.set(key, await cutOf(root, region.file, mode));
      const cut = cuts.get(key);
      if (cut === undefined) {
        reason('the checkout no longer holds the file, or the instrumenter does not cut it');
        continue;
      }
      const broken = extremeBreak(cut, identity);
      if ('reason' in broken) {
        reason(broken.reason);
        continue;
      }
      tried += 1;
      const now = { ...region, line: broken.line, end: broken.endLine };
      const { served, cache } = await ran({ [cut.path]: broken.text }, deadline);
      if (served === undefined) return { refused: `\`${command[0]}\` could not be started: no such command` };
      // A run that read no broken file says nothing of the break, however it ended.
      if (served.unread.length > 0) unbroken.push({ region: now, reason: 'no process the command started read the file, so the break was not run' });
      else if (served.late) hung.push(now);
      else {
        const end: RunEnd = judgedBy(root, file, asked.test, cache, { module: region.file, key: identity.key, apart: broken.apart });
        const verdict = policy.verdict(end);
        if (verdict === 'unjudged') unjudged.push({ region: now, reason: `the command exited ${served.exit}` });
        else ({ noticed, survived, notReached })[verdict].push(now);
      }
      await rm(cache, { recursive: true, force: true });
    }
    return { test: asked.test, survived, noticed, notReached, hung, unjudged, unbroken, pastCap };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** Why no run may start: a configured cache root every run would record into, or a platform that cannot stop what a run started. */
export function refusedBeforeRuns(root: string): ExtremeRefusal | undefined {
  if (configuredCacheRoot(root) !== undefined) {
    return { refused: 'the checkout\'s configuration names a cache root, which every run of the command records into, so a broken run would land in the record: ask from a checkout whose configuration names none' };
  }
  // Windows stops a process alone, not what it started, so a run stopped at its deadline would leave its workers running.
  if (process.platform === 'win32') return { refused: 'on Windows a run stopped at its deadline leaves the processes it started running, so a break that hangs cannot be stopped whole: ask on another platform' };
  return undefined;
}

/**
 * Each run records into a cache of its own under `scratch`, so what a run's
 * record says is that run's: no break folds into the checkout's record or into
 * another run's.
 */
export function runIn(scratch: string, command: readonly [string, ...string[]], cwd: string) {
  const stdio: StdioOptions = ['ignore', 2, 2];
  return async (files: Readonly<Record<string, string>>, deadline: number) => {
    const cache = await mkdtemp(join(scratch, 'run-'));
    const served = await servedRun(files, new Set(), command, cwd, { env: { [CACHE_VARIABLE]: cache }, supervision: { stdio, deadline } });
    return { served, cache };
  };
}

/**
 * The run with nothing broken, and how each test ended in it: `stopped` is
 * undefined for a test the run's record does not say how it ended, which no
 * break can be judged for. Refused when the command cannot start or is still
 * running after the unbroken deadline. `deadline` is what a break may take.
 */
export async function baselineOf(ran: ReturnType<typeof runIn>, root: string, file: string, tests: readonly NativeJourneyCase[], command: readonly [string, ...string[]], policy: ExtremePolicy): Promise<{ deadline: number; exit: number; stopped: (boolean | undefined)[] } | ExtremeRefusal> {
  const begun = performance.now();
  const { served, cache } = await ran({}, policy.unbrokenDeadline);
  if (served === undefined) return { refused: `\`${command[0]}\` could not be started: no such command` };
  if (served.late) return { refused: 'the command was still running with nothing broken after ten minutes, so it was stopped: ask with a command that runs the one test' };
  const stopped = tests.map((test) => judgedBy(root, file, test, cache).stopped);
  await rm(cache, { recursive: true, force: true });
  return { deadline: policy.deadlineAfter(performance.now() - begun), exit: served.exit, stopped };
}

/**
 * How one run's own record, kept in `cacheRoot`, has the asked test end, and
 * whether the test entered `region` in that run. `apart` holds the digests of
 * the other regions of the file that carry the region's key, which are not it. `stopped` is undefined when
 * the run recorded no such test, its record does not read, or it does not say.
 */
export function judgedBy(root: string, file: string, asked: NativeJourneyCase, cacheRoot: string, region?: { module: string; key: string; apart: ReadonlySet<string> }): { stopped: boolean | undefined; entered: boolean } {
  try {
    let stopped: boolean | undefined;
    let entered = false;
    // `name` chooses by what a name contains when none is exact, so the test a run recorded is the asked one only when it is called what the asked one is.
    for (const { ran, recording } of testsRan(root, file, asked.name, cacheRoot)) {
      const { test } = ran;
      if (test == null || test.name !== asked.name || test.file !== asked.file) continue;
      const index = caseSectionsAt(recording, ['index']).index;
      const own = index === undefined ? undefined : decodeExecutionTests(index).find(({ id }) => id === test.id);
      if (own?.stopped !== undefined) stopped = (stopped ?? false) || own.stopped;
      if (region === undefined || entered) continue;
      askCoverageFile(recording, (coverage) => {
        for (const { file: module, regions } of ran.modules) {
          if (module !== region.module) continue;
          const blocks = recordedBlocks(coverage, module);
          // Emptying a region keeps its row and key and changes its digest, so the key and a digest no other region of that key holds say it is the one.
          entered ||= regions.some((each) => {
            const held = each.entered && each.source ? identityOf(coverage, blocks, each) : undefined;
            return held?.key === region.key && !region.apart.has(held.digest);
          });
        }
      });
    }
    return { stopped, entered };
  } catch {
    // A record that does not read says nothing of how the test ended.
    return { stopped: undefined, entered: false };
  }
}

/** The source regions the asked test entered in every suite that recorded it, once each, fewest other tests first. */
export function enteredRegions(root: string, file: string, name: string | undefined, broken: ReadonlySet<string>): { test: NativeJourneyCase; regions: Asked[] } | ExtremeRefusal {
  const suites = testsRan(root, file, name);
  const named = suites.filter((suite) => suite.ran.test != null);
  const test = named[0]?.ran.test;
  if (test == null) return { refused: suites.map((suite) => suite.ran.notRecorded).find((why) => why != null) ?? 'the recording names no test to read' };
  if (named.length > 1) return { refused: 'more than one suite recorded the test, so which recording names the regions to break cannot be told: ask from a checkout whose record holds one suite for it' };
  const regions = new Map<string, Asked>();
  for (const { ran, recording } of named) {
    askCoverageFile(recording, (coverage) => {
      const mode = instrumentModeOf(coverage.instrumentation);
      const walked = mode === 'loads' ? undefined : mode;
      for (const { file: module, regions: ranRegions } of ran.modules) {
        const blocks = recordedBlocks(coverage, module);
        for (const region of ranRegions.filter((region) => breakable(region, broken))) {
          const identity = identityOf(coverage, blocks, region);
          const key = `${walked ?? ''}\0${module}\0${identity === undefined ? `${region.kind}\0${region.line}\0${region.end}` : `${identity.key}\0${identity.digest}`}`;
          const held = regions.get(key);
          if (held === undefined || region.others < held.region.others) regions.set(key, { region: placed(module, region), mode: walked, identity });
        }
      }
    });
  }
  const order = (a: Asked, b: Asked): number =>
    a.region.others - b.region.others || codeUnitOrder(a.region.file, b.region.file) || a.region.line - b.region.line || a.region.end - b.region.end;
  return { test, regions: [...regions.values()].sort(order) };
}

const breakable = (region: NativeRanRegion, broken: ReadonlySet<string>): boolean => region.entered && region.source && broken.has(region.kind);

function placed(file: string, region: NativeRanRegion): ExtremeRegion {
  const { kind, line, end, others } = region;
  return { file, kind, line, end, others, ...(region.function == null ? {} : { function: region.function }) };
}

/** Every block the recording holds for the module's instrumented rows. */
function recordedBlocks(coverage: TestCoverageView, module: string): number[] {
  return findModules(coverage, module)
    .filter((row) => coverage.moduleInstrumented.at(row) === 1)
    .flatMap((row) => Array.from({ length: coverage.moduleBlocks.at(row + 1) - coverage.moduleBlocks.at(row) }, (_, at) => coverage.moduleBlocks.at(row) + at));
}

/** The identity of the one recorded block the region was entered as, by its kind, its lines and its name; undefined when no one block is. */
function identityOf(coverage: TestCoverageView, blocks: readonly number[], region: NativeRanRegion): Asked['identity'] {
  const found = new Map<string, { key: string; digest: string }>();
  for (const block of blocks) {
    if (BLOCK_KINDS[coverage.blockKind.at(block)] !== region.kind || coverage.blockSource.at(block) !== 1) continue;
    if (coverage.blockStart.at(block) !== region.line || coverage.blockEnd.at(block) !== region.end) continue;
    const name = coverage.string(coverage.blockName.at(block));
    if (region.function != null && name !== region.function) continue;
    const key = regionKey({ kind: region.kind, name, path: coverage.string(coverage.blockPath.at(block)), source: true });
    const digest = coverage.string(coverage.blockDigest.at(block));
    found.set(`${key}\0${digest}`, { key, digest });
  }
  return found.size === 1 ? [...found.values()][0] : undefined;
}

/** One file as the checkout holds it now, cut as a seam under the recording's probes would cut it. */
export interface Cut {
  readonly path: string;
  readonly source: string;
  /** Each row the cut makes at the file's own lines, beside the block it was made from and its {@link regionKey}. */
  readonly rows: readonly { readonly row: CoverageBlock; readonly block: Block; readonly key: string }[];
}

export async function cutOf(root: string, file: string, mode: WalkMode): Promise<Cut | undefined> {
  const path = await realpath(join(root, file)).catch(() => undefined);
  if (path === undefined) return undefined;
  const source = await readFile(path, 'utf8');
  const cut = sourceCut(source, path, mode);
  if (cut === undefined) return undefined;
  const blocks = new Map(cut.blocks.map((block) => [block.ordinal, block]));
  const rows = cut.rows.flatMap((row) => {
    const block = blocks.get(row.ordinal);
    return block === undefined ? [] : [{ row, block, key: regionKey(row) }];
  });
  return { path, source, rows };
}

/**
 * The broken block: the cut file's text with the recorded region broken in the
 * extreme, and where the block stands now; or why it cannot be broken. The
 * block is the one row of today's cut that carries the recorded region's
 * {@link regionKey} and digest; a region whose digest moved is not broken.
 */
export function extremeBreak(cut: Cut, identity: NonNullable<Asked['identity']>): { text: string; line: number; endLine: number; apart: ReadonlySet<string> } | { reason: string } {
  const named = cut.rows.filter(({ key }) => key === identity.key);
  if (named.length === 0) return { reason: 'no region the file is cut into now is the one the record holds' };
  // Regions the walk names alike, such as two callbacks to one method, are told apart by what each holds.
  const held = named.filter(({ row }) => row.digest === identity.digest);
  if (held.length > 1) return { reason: 'more than one region of the file is the one the record holds, so which to break cannot be told' };
  const [match] = held;
  if (match === undefined) return { reason: 'its source changed since the recording, so the record says nothing about it as it is now' };
  const { row, block } = match;
  if (row.startLine === undefined || row.endLine === undefined) return { reason: 'the region stands at no line of the file' };
  const broken = breakText(cut.path, cut.source, block);
  if ('reason' in broken) return broken;
  // A region of the key already in the form this one is broken to would hold its digest in the broken run: the run would not say which was entered.
  const emptied = broken.text.slice(block.start, block.end + broken.text.length - cut.source.length);
  if (named.some((each) => each !== match && cut.source.slice(each.block.start, each.block.end) === emptied)) {
    return { reason: 'another region the walk names alike already holds the broken form, so which of the two a run enters cannot be told' };
  }
  const apart = new Set(named.filter((each) => each !== match).map((each) => each.row.digest));
  return { text: broken.text, line: row.startLine, endLine: row.endLine, apart };
}
