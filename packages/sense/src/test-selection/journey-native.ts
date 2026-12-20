/**
 * A journey file read for one change, with the reading done by the addon.
 *
 * Two questions, and neither expands the file. `selectJourneyFile` answers the
 * one `variance select` asks — which test files — in the addon, graph walk
 * included; only what a `/// <depends>` declares is added after, in TypeScript,
 * from the part of the file that holds its readers. `projectJourneyFile` answers the one a reader of regions asks,
 * by handing back the part of the file the change can see.
 *
 * `decodeExecutionIndex` expands every crossing into an object, which is the
 * right shape for a small index and an impossible one for a stitched day of
 * shards: 280 million crossings in a 33 MiB file exhaust any heap a CLI runs in.
 * A question about a change needs a handful of modules, so the addon opens the
 * file, expands the sets of the regions the change lands on, and hands back an
 * `ExecutionIndex` holding the tests and the changed modules only. Every reader
 * of a change — `coveringChange`, `narrowByJourneys` — answers it exactly as it
 * answers the whole file, because nothing it looks at was left out
 * (`native/src/journey_query.rs` says what is kept).
 */

import { open, type FileHandle } from 'node:fs/promises';
import { EDGE_KINDS, RUNTIME_EDGES, type Relations } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { native, nativeRefusal } from '../addon.js';
import type { NativeJourneyChange, NativeJourneyGraph, NativeMotionModules, NativeMotionSide } from '../native-journey.js';
import type { NativeScopeAsk, NativeScopeRead } from '../native-scope.js';
import { declaredBehindFiles } from './declared.js';
import type { LineRange } from './diff-lines.js';
import { declaredReach, dependsReaders, type JourneySelectionOptions } from './execution-select.js';
import { SET_EXECUTION_FORMAT, sharedCrossings } from './execution-set-format.js';
import type { ExecutionBlock, ExecutionCrossing, ExecutionIndex } from './reverse.js';
import { ignoredBy, withoutPaths } from './route.js';
import type { ExecutionNarrowing } from './narrowing.js';

/**
 * `narrowByJourneys` over the journey file at `file`, answered by the addon.
 *
 * The addon reads the file, charges each changed line to its region, walks the
 * graph for whatever the record cannot answer, and returns the test files; the
 * rules are `narrowByJourneys`'s, and that function is the reading when this
 * one returns `undefined` — no addon with the entry, or a file in another
 * spelling.
 */
export async function selectJourneyFile(
  file: string,
  changed: ReadonlyMap<string, readonly LineRange[]>,
  options: JourneySelectionOptions = {},
): Promise<ExecutionNarrowing | undefined> {
  const select = native()?.selectJourneys;
  if (select === undefined || (await casesVersion(file)) !== SET_EXECUTION_FORMAT) return undefined;
  const graph = options.relations === undefined ? undefined : flatten(options.relations);
  const declines = options.unmeasured === 'nothing';
  // What the suite ignores never reaches the addon, as it never reaches `narrowByJourneys`'s loop.
  const ignored = ignoredBy(options.ignore, changed.keys());
  const selected = select(file, nativeChange(withoutPaths(changed, ignored), options.read), graph, declines);
  // An addon that cannot decline walked the graph anyway, and its answer is not this suite's.
  if (declines && selected.declined === undefined) return undefined;
  // What a module declared of an ignored file, or of a file whose run loads a changed one, is the record's,
  // read off the part of it that holds the module.
  const declared = declaredBehindFiles(options.relations, changed.keys());
  const readers = dependsReaders(options.relations, [...ignored, ...declared]);
  const projected = readers.length === 0 ? undefined : await projectJourneyFile(file, new Map(readers.map((reader) => [reader, []])));
  if (readers.length > 0 && projected === undefined) return undefined;
  const index: ExecutionIndex = projected?.index ?? { tests: selected.whole.map((test) => ({ id: test, file: test, name: test })), modules: [] };
  const reach = declaredReach(index, options.relations, ignored, options.unmeasured, declared);
  const unread = declines ? selected.unread : [...selected.unread, ...reach.unread];
  return {
    whole: [...selected.whole].sort(codeUnitOrder),
    entered: [...new Set([...selected.entered, ...reach.entered])].sort(codeUnitOrder),
    unread: [...unread].sort(codeUnitOrder),
    ...(declines ? { declined: [...selected.declined!, ...reach.unread].sort(codeUnitOrder) } : {}),
    ...(options.ignore === undefined ? {} : { ignored }),
    stale: [],
  };
}

/** The file graph as the addon's walks read it. */
export function flatten(relations: Relations): NativeJourneyGraph {
  return {
    names: relations.names,
    kinds: relations.kinds,
    dependsOffset: relations.depends.offset,
    dependsTarget: relations.depends.target,
    dependsKind: relations.depends.kind,
    dependentsOffset: relations.dependents.offset,
    dependentsTarget: relations.dependents.target,
    dependentsKind: relations.dependents.kind,
    through: RUNTIME_EDGES.map((kind) => EDGE_KINDS.indexOf(kind)),
    shadows: [...relations.shadows].map(([file, shadows]) => ({ file, shadows })),
  };
}

function nativeChange(
  changed: ReadonlyMap<string, readonly LineRange[]>,
  read?: JourneySelectionOptions['read'],
): NativeJourneyChange[] {
  return [...changed].map(([path, ranges]) => ({
    file: path,
    ranges: ranges.flatMap((range) => [range.start, range.end]),
    ...(read?.has(path) === true ? { read: read.get(path)! } : {}),
  }));
}

/**
 * The journey file at `file`, cut down to what `changed` can ask about.
 *
 * `undefined` when the file is not the journey spelling the addon reads, or no
 * addon with the entry loaded, or one that answers in an older shape: the caller decodes the whole file instead, which
 * is the same answer at the cost the addon exists to avoid.
 */
export async function projectJourneyFile(
  file: string,
  changed: ReadonlyMap<string, readonly LineRange[]>,
  section?: 'before',
): Promise<JourneyProjection | undefined> {
  const addon = native();
  const project = addon?.projectJourneys;
  if (project === undefined) return undefined;
  // A section is asked for only after `motionModulesOf` read that part in the set spelling.
  if (section === undefined && (await casesVersion(file)) !== SET_EXECUTION_FORMAT) return undefined;
  const projected = project(file, nativeChange(changed), section);
  const { sets, texts, regions } = projected;
  // An addon built before regions crossed as columns answers in a shape this reading has no rows in.
  if (sets === undefined || texts === undefined) return undefined;
  // Regions holding the same pair of sets share one read-only `crossings` array, as `decodeSetExecutionIndex` reads them.
  const shared = sharedCrossings((set) => sets[set]!, sets.length);
  const blockAt = (at: number): ExecutionBlock => {
    const called = regions.called[at]!;
    const overwritten = regions.overwritten[at]!;
    return {
      kind: texts[regions.kind[at]!]!,
      name: texts[regions.name[at]!]!,
      path: texts[regions.path[at]!]!,
      startLine: regions.startLine[at]!,
      endLine: regions.endLine[at]!,
      source: regions.source[at] === 1,
      ...(regions.loaded[at] === 1 ? { loaded: true as const } : {}),
      crossings: called === NO_SET ? NO_CROSSINGS : shared(called, overwritten === NO_SET ? undefined : overwritten),
    };
  };
  const index: ExecutionIndex = {
    tests: projected.tests.map((test) => ({
      id: test.id,
      file: test.file,
      name: test.name,
      ...(test.stopped == null ? {} : { stopped: test.stopped }),
      ...(test.duration == null ? {} : { duration: test.duration }),
      ...(test.limit == null ? {} : { limit: test.limit }),
      ...(test.said == null ? {} : { said: test.said }),
    })),
    modules: projected.modules.map((module, at) => {
      const blocks: ExecutionBlock[] = [];
      for (let region = regions.blocks[at]!; region < regions.blocks[at + 1]!; region++) blocks.push(blockAt(region));
      return { file: module, blocks };
    }),
  };
  return { index, files: [...projected.files].sort(codeUnitOrder) };
}

/**
 * The modules `caseMotion` could find moved between two records' cases, named
 * by the addon set against set: the ones whose regions or kept callers differ,
 * the ones only the base holds, and the ones a kept base case crossed. A side
 * reads the record's case index, or its `before` part. `undefined` when a side
 * is not in the set spelling the addon opens; a set-spelled side with no addon
 * is refused, never compared in JavaScript instead.
 */
export async function motionModulesOf(base: NativeMotionSide, now: NativeMotionSide): Promise<NativeMotionModules | undefined> {
  const addon = native();
  if (addon !== undefined) return addon.motionModules(base, now) ?? undefined;
  for (const { file } of [base, now]) {
    if ((await casesVersion(file)) === SET_EXECUTION_FORMAT) {
      throw new Error(`case motion of ${file} is compared by the native addon, which did not load: ${nativeRefusal() ?? ''}`);
    }
  }
  return undefined;
}

/**
 * The scope's functions as `scopeFunctions` read them, longest first: the rows shown, counts and a test's off-page
 * steps in files with judged breaks. Says why not when no addon with the reader loaded, or a record is not in the
 * journey spelling it opens: the area is never listed in JavaScript instead.
 */
export async function readScope(ask: NativeScopeAsk): Promise<NativeScopeRead | { readonly unread: string }> {
  const read = native()?.scopeFunctions;
  if (read === undefined) return { unread: 'the native addon that reads a folder where its record is did not load' };
  for (const record of ask.records) {
    if ((await casesVersion(record)) !== SET_EXECUTION_FORMAT) return { unread: `the record at ${record} is not in the journey spelling a folder is read in; record the suite again` };
  }
  return read(ask);
}

/** The crossings of every region a change did not ask about. */
const NO_CROSSINGS: readonly ExecutionCrossing[] = Object.freeze([]);

/** The place a region names in the answer's `sets` where it names none (`NO_SET` in `native/src/journey_query.rs`). */
const NO_SET = 0xffffffff;

export interface JourneyProjection {
  readonly index: ExecutionIndex;
  /** Every file the journey holds a row for, which `index.modules` no longer is. */
  readonly files: readonly string[];
}

/**
 * The layout version of the case index at `file`, read off headers alone: the
 * `cases` section's when `file` is a record carrying one, the file's own when
 * it is an index by itself.
 */
async function casesVersion(file: string): Promise<number | undefined> {
  const handle = await open(file, 'r');
  try {
    const outer = await headerAt(handle, 0);
    if (outer === undefined) return undefined;
    const cases = outer.sections?.find((section) => section.name === 'cases' && section.rows === undefined);
    if (cases === undefined) return outer.version;
    return (await headerAt(handle, outer.base + cases.offset))?.version;
  } catch {
    return undefined;
  } finally {
    await handle.close();
  }
}

interface ColumnSection {
  readonly name: string;
  readonly offset: number;
  readonly rows?: number;
}

interface ColumnHeader {
  readonly version?: number;
  readonly sections?: readonly ColumnSection[];
  /** Where the columns this header indexes start. */
  readonly base: number;
}

async function headerAt(handle: FileHandle, at: number): Promise<ColumnHeader | undefined> {
  const length = Buffer.alloc(4);
  if ((await handle.read(length, 0, 4, at)).bytesRead < 4 || length[0] === 0x7b) return undefined;
  const size = length.readUInt32LE(0);
  if (size === 0 || size > 1 << 20) return undefined;
  const header = Buffer.alloc(size);
  await handle.read(header, 0, size, at + 4);
  const parsed = JSON.parse(header.toString('utf8').replace(/\0+$/u, '')) as { version?: unknown; sections?: unknown };
  return {
    ...(typeof parsed.version === 'number' ? { version: parsed.version } : {}),
    ...(Array.isArray(parsed.sections) ? { sections: parsed.sections as readonly ColumnSection[] } : {}),
    base: at + 4 + size,
  };
}
