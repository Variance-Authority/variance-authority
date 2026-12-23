import { native } from '../addon.js';
import type { NativeRangeReach } from '../native-range-reach.js';
import { whyAbsent } from './native-modules.js';
import type { CoveringRegion } from './covering-change.js';
import type { ExecutionTest, SourceTestRange } from './reverse.js';

/**
 * The one word every client paints for a range, ranked by the reader: an
 * `entered` {@link Reach} is `walked` when two or more cases called in, or one
 * did beside a case that stopped, one whose run of it is not known, or code a
 * comment leaves out of the recording, and `alone`
 * when one did and every case that could have reached it finished; any other
 * reach is its own word. Absent when the reach is `overwritten`, `left-out` or
 * `unknown`, or when one case called in and whether the others stopped was not
 * recorded.
 */
export type RangeState = 'walked' | 'alone' | 'loaded' | 'hole' | 'unwalked';

/**
 * How far the record says cases got into a range, read by every covering answer
 * and the review: `entered`, a case called in; `loaded`, only while its module
 * evaluated; `overwritten`, a case ran it in a text an edit wrote over, so which
 * case is not known; `left-out`, a comment leaves code of it out of the recording,
 * so a case that ran that code is not recorded; and with nobody in, `hole` when a case that could have
 * reached it stopped, `unwalked` when each finished, `unknown` when not recorded.
 */
export type Reach = 'entered' | 'loaded' | 'overwritten' | 'left-out' | 'hole' | 'unwalked' | 'unknown';

/** The part of a range its reach and its state are read from. */
export type ReachRecord = Pick<SourceTestRange, 'tests' | 'loaded' | 'stopped' | 'overwritten'> & Pick<CoveringRegion, 'leftOut'>;

/** The reach a range's cases, its load flag, its stopped cases and its cases not known to have run it add up to. */
export function reachOf(range: ReachRecord): Reach {
  return addon('rangeReach')(...crossed(range));
}

/** The one state a range's cases and stopped cases add up to, or absent. */
export function stateOf(range: ReachRecord): RangeState | undefined {
  return addon('rangeState')(...crossed(range)) ?? undefined;
}

/** What the addon's rule reads of a range. */
function crossed(range: ReachRecord): Parameters<Required<NativeRangeReach>['rangeReach']> {
  const called = range.tests.filter((test) => test.loaded !== true).length;
  return [
    called,
    (range.overwritten?.length ?? 0) > 0,
    range.leftOut === true,
    range.loaded === true || range.tests.length > called,
    range.stopped === undefined ? undefined : range.stopped.length > 0,
  ];
}

/** The rule of a range's reach and state is the addon's (`native/src/range_reach.rs`), and `ask uses` asks the same one. */
function addon<Name extends keyof NativeRangeReach>(name: Name): Required<NativeRangeReach>[Name] {
  const read = native()?.[name];
  if (read === undefined) throw new Error(`reading how far cases got requires the Sense native addon: ${whyAbsent(name)}`);
  return read as Required<NativeRangeReach>[Name];
}

/**
 * The record a changed region's reach and state are read from: its callers,
 * and its passengers as cases that were inside it only while its module
 * evaluated, which is what `loaded` means on a range.
 */
export function regionRecord(region: CoveringRegion): ReachRecord {
  return {
    ...region,
    tests: [...region.tests, ...(region.passengers ?? []).map((test) => ({ ...test, loaded: true as const }))],
  };
}

/**
 * The records of several suites over one range, read as one: a stop nobody
 * recorded stays unknown, and a case two suites both ran is one case, since
 * deleting it leaves both without it. A case one suite ran in another text is
 * not known to have run the range unless another suite says it called in. The
 * one join every reading across suites makes before its reach (spec 0063).
 */
export function joinedRecord(ranges: readonly ReachRecord[]): ReachRecord {
  const stopped: ExecutionTest[] | undefined = ranges.every((range) => range.stopped !== undefined)
    ? once(ranges.flatMap((range) => range.stopped!))
    : undefined;
  const tests = once(ranges.flatMap((range) => range.tests));
  const called = new Set(tests.filter((test) => test.loaded !== true).map(declaredCaseKey));
  const overwritten = once(ranges.flatMap((range) => range.overwritten ?? [])).filter((test) => !called.has(declaredCaseKey(test)));
  return {
    tests,
    ...(ranges.some((range) => range.loaded === true) ? { loaded: true as const } : {}),
    ...(stopped === undefined ? {} : { stopped }),
    ...(overwritten.length === 0 ? {} : { overwritten }),
    ...(ranges.some((range) => range.leftOut === true) ? { leftOut: true as const } : {}),
  };
}

/** A declared case by where it is declared, since each record numbers its own cases. */
export function declaredCaseKey(test: Pick<ExecutionTest, 'file' | 'name'>): string {
  return `${test.file}\0${test.name}`;
}

/**
 * Each declared case once, named by where it is declared, since each record numbers its own
 * cases; one that walked the range outranks one that was there only while its module loaded.
 */
function once<Case extends ExecutionTest & { readonly loaded?: true }>(cases: readonly Case[]): Case[] {
  const kept = new Map<string, Case>();
  for (const one of cases) {
    const held = kept.get(declaredCaseKey(one));
    if (held === undefined || (held.loaded === true && one.loaded !== true)) kept.set(declaredCaseKey(one), one);
  }
  return [...kept.values()];
}

/** A region as {@link outermostOf} reads it: its lines, its code kind and the word its reach is said in. */
export interface ReachedRegion {
  readonly kind: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly reach: string;
}

/**
 * The regions a reader counts: each one whose reach differs from the region
 * around it. A function no case covered is one finding, not one per branch
 * inside it. A region is around another only where it holds every line of it:
 * an `else` that opens on the line its `then` closes on is beside it, and so
 * is a branch with the same lines as another branch, a one-line ternary's arm.
 *
 * @param folded Handed each region left out, with the counted region it is read as part of.
 */
export function outermostOf<Region extends ReachedRegion>(
  regions: readonly Region[],
  folded?: (part: Region, into: Region) => void,
): readonly Region[] {
  const sorted = [...regions].sort((left, right) => left.startLine - right.startLine || right.endLine - left.endLine);
  const kept: Region[] = [];
  const open: { readonly region: Region; readonly into: Region }[] = [];
  const around = (outer: Region, inner: Region): boolean =>
    outer.startLine <= inner.startLine && inner.endLine <= outer.endLine
    && !(outer.kind === 'branch' && inner.kind === 'branch' && outer.startLine === inner.startLine && outer.endLine === inner.endLine);
  for (const region of sorted) {
    while (open.length > 0 && !around(open.at(-1)!.region, region)) open.pop();
    const parent = open.at(-1);
    if (parent?.region.reach === region.reach) {
      folded?.(region, parent.into);
      open.push({ region, into: parent.into });
      continue;
    }
    kept.push(region);
    open.push({ region, into: region });
  }
  return kept;
}
