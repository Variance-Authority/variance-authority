/**
 * Bridges: files that recorded calls fan into and out of. A bridge stands
 * between two or more files that call and two or more they reach, so an edit
 * on one side is seen from all of the other.
 *
 * Neither source can name one alone. The import graph names every file with
 * two importers and two imports, crossed or not. The recording knows which
 * calls were made, but a barrel runs nothing, so it is in no recorded call.
 * The walk that prepares the journeys follows each call's import to the
 * function it names, and keeps the files that handed the name on.
 */

// compass: variance-authority.reach.relations

import { EDGE_KINDS, type EdgeKind, type Relations } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { entry, journeysPath } from './journeys.js';
import { readPublishedSources } from './published.js';
import { sourceIndexPath } from './source-index.js';
import { isTestPath } from './test-path.js';
import { walkedFrom } from './test-selection/local-view-read.js';
import { valueExports } from './value-exports.js';

/** One file that calls were observed crossing, from two or more files into two or more. */
export interface Bridge {
  readonly file: string;
  /**
   * The values it declares and exports, by the names it exports them under; a
   * type is none. A file with several can be split between them, and one with a
   * single export holds all its code behind it. Absent on a barrel, and where
   * the index names none, as for one that writes `exports.name =`.
   */
  readonly exports?: readonly string[];
  /** Files whose calls crossed it. */
  readonly callers: number;
  /** Files those calls went on into. */
  readonly reached: number;
  /** Callers and reached files that one case joined, of the `callers × reached` there could be. */
  readonly pairs: number;
  /** Cases that crossed it. */
  readonly cases: number;
}

/** The bridges of some recordings, the narrower of the two sides widest first. */
export interface Bridges {
  /** Cases read, over every recording that answered. */
  readonly cases: number;
  /** Files whose own functions were called and called on. */
  readonly own: readonly Bridge[];
  /** Files a called name was imported through, whatever else they hold. */
  readonly barrels: readonly Bridge[];
  /**
   * Files two or more others import, importing two or more, that are in
   * neither list. No call was observed crossing them on both sides, which does
   * not prove that none does.
   */
  readonly unseen: number;
  /** Recordings that could not answer, and why. */
  readonly missed: readonly { readonly suite?: string; readonly reason: string }[];
}

/** One suite's commits' recording as the caller selected it, or the only one there is. Where none is there, the local one is read. */
export interface BridgesRecord {
  readonly suite?: string;
  readonly recording: string;
}

/**
 * The bridges in `records`, whose journeys `variance index` prepared, over the
 * import graph `relations`. Only a call a case was observed making is counted,
 * a test file is never a side, and no case is joined with another: two that
 * each went half the way crossed nothing. With `within`, only its files are
 * named; the calls counted for them are still every call.
 */
export async function coverageBridges(root: string, records: readonly BridgesRecord[], relations: Relations, within?: ReadonlySet<string>): Promise<Bridges> {
  const index = sourceIndexPath(root);
  const own = new Crossings();
  const barrels = new Crossings();
  const missed: { suite?: string; reason: string }[] = [];
  let cases = 0;
  for (const { suite, recording } of records) {
    const seen = entry('journeysBridges')(index, walkedFrom(root, recording, { suite }), journeysPath(index, suite));
    if (typeof seen.notPrepared === 'string') {
      missed.push({ ...(suite === undefined ? {} : { suite }), reason: seen.notPrepared });
      continue;
    }
    cases += seen.cases;
    own.add(seen.text, seen.through, seen.throughCases);
    barrels.add(seen.text, seen.barrels, seen.barrelCases);
  }
  const named = { own: own.bridges(), barrels: barrels.bridges() };
  const both = new Set([...named.own, ...named.barrels].map((bridge) => bridge.file));
  const inScope = (file: string) => within === undefined || within.has(file);
  return {
    cases,
    own: await withExports(index, named.own.filter((bridge) => inScope(bridge.file))),
    barrels: named.barrels.filter((bridge) => inScope(bridge.file)),
    unseen: twoSided(relations).filter((file) => !both.has(file) && inScope(file)).length,
    missed,
  };
}

/** Each bridge with the values its file declares and exports, from the parses the index holds. */
async function withExports(index: string, bridges: readonly Bridge[]): Promise<readonly Bridge[]> {
  if (bridges.length === 0) return bridges;
  const { indexed } = await readPublishedSources(index);
  return bridges.map(({ file, ...rest }) => {
    const values = valueExports(indexed(file)?.parsed ?? {});
    const exports = [...new Set(values.flatMap(({ exported, from }) => (exported === undefined || from !== undefined ? [] : [exported])))];
    return { file, ...(exports.length === 0 ? {} : { exports }), ...rest };
  });
}

/** The pairs each file was crossed by, over every recording read. */
class Crossings {
  readonly #reached = new Map<string, Map<string, Set<string>>>();
  readonly #cases = new Map<string, number>();

  /** One recording's rows, numbered into `text`. Two recordings hold different cases, so theirs add up. */
  add(text: readonly string[], through: Uint32Array, cases: Uint32Array): void {
    for (let at = 0; at < through.length; at += 3) {
      const [middle, caller, reached] = [0, 1, 2].map((part) => text[through[at + part]!]!) as [string, string, string];
      const callers = this.#reached.get(middle) ?? new Map<string, Set<string>>();
      this.#reached.set(middle, callers);
      callers.set(caller, (callers.get(caller) ?? new Set()).add(reached));
    }
    for (let at = 0; at < cases.length; at += 2) {
      const middle = text[cases[at]!]!;
      this.#cases.set(middle, (this.#cases.get(middle) ?? 0) + cases[at + 1]!);
    }
  }

  bridges(): readonly Bridge[] {
    const narrower = (bridge: Bridge) => Math.min(bridge.callers, bridge.reached);
    return [...this.#reached]
      .map(([file, callers]) => ({
        file,
        callers: callers.size,
        reached: new Set([...callers.values()].flatMap((files) => [...files])).size,
        pairs: [...callers.values()].reduce((sum, files) => sum + files.size, 0),
        cases: this.#cases.get(file) ?? 0,
      }))
      .filter((bridge) => narrower(bridge) > 1)
      .sort((a, b) => narrower(b) - narrower(a) || b.pairs - a.pairs || codeUnitOrder(a.file, b.file));
  }
}

/** What a caller takes a value through: a type is erased, and a stylesheet hands on no name. */
const VALUE_EDGES: ReadonlySet<EdgeKind> = new Set<EdgeKind>(['imports', 'reexports', 'dynamic']);

/** Whether a file is the repository's and no test: what a side is counted in. */
const isOwn = (file: string): boolean => !isTestPath(file) && !file.includes('node_modules/');

/** Files that two or more others import and that import two or more, no test file counted. */
function twoSided({ names, kinds, depends, dependents }: Relations): readonly string[] {
  const sides = (id: number, { offset, target, kind }: Relations['depends']): number => {
    const ends = new Set<number>();
    for (let at = offset[id]!; at < offset[id + 1]!; at += 1) {
      const end = target[at]!;
      if (VALUE_EDGES.has(EDGE_KINDS[kind[at]!]!) && kinds[end] === 0 && isOwn(names[end]!)) ends.add(end);
    }
    return ends.size;
  };
  return names.filter((name, id) => kinds[id] === 0 && isOwn(name) && sides(id, dependents) > 1 && sides(id, depends) > 1);
}
