// compass: variance-authority/runtime/attention
/**
 * The two records case motion compares, read only as far as it compares them.
 *
 * `caseMotion` compares regions, and a module yields nothing when the diff did
 * not touch it and its regions and their callers are the same at both ends.
 * Most modules of a record are that module, and decoding both records whole to
 * find so is what exhausted the heap. So the addon names the other modules,
 * set against set (`motionModulesOf`), and each side is projected on those
 * alone, every region of them with its cases, for `caseMotion` to compare as
 * it always has.
 */

import {
  motionModulesOf,
  projectJourneyFile,
  type ExecutionIndex,
  type NativeMotionSide,
} from '@variance-authority/sense/test-selection';
import { keepCases } from './covering-scope.js';

/** What a comparison reads of its two records, once the base is known to read. */
export interface MotionSides {
  /** The base's modules a compared base case crossed, overwritten or not. */
  readonly cased: readonly string[];
  /**
   * Both sides, each holding every module the comparison can find moved, and
   * the ones in `touched`, which the diff names; only `file`, when given. The
   * base holds only the cases of `base.files`, when given.
   */
  read(touched: Iterable<string>, file?: string): Promise<{ readonly held: ExecutionIndex; readonly now: ExecutionIndex }>;
}

/** How a side is read whole, as `readExecutionIndex` reads it. */
export interface WholeSides {
  base(): ExecutionIndex | Promise<ExecutionIndex>;
  now(): Promise<ExecutionIndex>;
}

/**
 * The comparison of `base` with `now`. The base is read here, so a base that
 * does not read throws here, before any diff is asked for.
 *
 * A side in a spelling the addon does not open — a record written in rows, or
 * an addon that did not load — is decoded whole by `whole`, as
 * `readExecutionIndex` already reads that spelling. That is the error path for
 * unread spellings, not a second reader: a record in the set spelling is only
 * ever read by the addon here.
 */
export async function motionSides(base: NativeMotionSide, now: NativeMotionSide, whole: WholeSides): Promise<MotionSides> {
  const named = motionModulesOf(base, now);
  if (named === undefined) return wholeSides(base, whole);
  return {
    cased: named.cased,
    async read(touched, file) {
      const modules = new Set([...named.moved, ...named.unread, ...touched]);
      const asked = new Map<string, readonly []>([...modules].filter((module) => file === undefined || module === file).map((module) => [module, []]));
      const held = await projectJourneyFile(base.file, asked, base.section);
      const current = await projectJourneyFile(now.file, asked, now.section);
      // `motionModulesOf` opened both, so the same addon projects both.
      if (held === undefined || current === undefined) throw new Error(`the addon named what moved between ${base.file} and ${now.file}, and did not project them`);
      return { held: kept(held.index, base), now: current.index };
    },
  };
}

async function wholeSides(base: NativeMotionSide, whole: WholeSides): Promise<MotionSides> {
  const held = kept(await whole.base(), base);
  const cased = held.modules.filter((module) => module.blocks.some((block) => block.crossings.length > 0)).map((module) => module.file);
  return { cased, read: async () => ({ held, now: await whole.now() }) };
}

/** The side's cases, narrowed to its test files when it names some. */
function kept(index: ExecutionIndex, side: NativeMotionSide): ExecutionIndex {
  if (side.files === undefined) return index;
  const files = new Set(side.files);
  return keepCases(index, new Set(index.tests.filter((test) => files.has(test.file)).map((test) => test.id)));
}
