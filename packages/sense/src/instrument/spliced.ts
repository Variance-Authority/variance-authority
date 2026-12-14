/**
 * What a block is, and the addon's answer for one module.
 *
 * One rule generates the whole set: **a block is a region with exactly one arrival
 * condition**, and a probe is placed only where control can diverge. Entering a
 * `try` block is implied by entering the region around it, so it gets nothing;
 * entering its `catch` is not, so it gets a probe. A loop body may run zero times.
 * The code after an `if` is not implied by the code before it, because a branch may
 * have left. That test — *does reaching here follow from reaching the enclosing
 * region* — is the whole of the design, and it is why this is not statement
 * coverage under another name.
 *
 * The descent that applies the rule is the addon's,
 * [`walk.rs`](../../native/instrument/src/walk.rs), and there is no
 * other. What stays here is what a caller has to understand: the vocabulary a
 * report is written in, and the columns the addon answers in. The tree never
 * crosses into JavaScript, which is most of what a module used to cost to
 * instrument; what crosses is the instrumented text and one column per block
 * field.
 *
 * ## What is deliberately not a decision
 *
 * Ternaries, `&&`, `||`, `??` and `?.` belong to the region that contains them
 * ([the execution record](https://variance-authority.dev/docs/execution-record#blocks)). For
 * `if (order.isPremium && order.total > 100)` the fact worth recording is which
 * branch ran, not which operand short-circuited, and a change to either operand
 * still reaches every test that evaluated the condition — through the region the
 * condition sits in. They are deliberately not taken first.
 */

import { native, nativeRefusal } from '../addon.js';
import type { NativeScanner } from '../native.js';

/**
 * How much of the rule is applied.
 *
 * `presence` is the rule as stated above: every region with its own arrival
 * condition. `entries` keeps only the regions control arrives at from outside
 * the text — the module and each function — and lets every decision inside a
 * function belong to the function. Both walks number, name and digest the
 * regions they keep the same way, so a function has the same address under
 * either; what differs is how many regions there are and how much a probe set
 * costs to carry.
 *
 * `loads` applies none of it: no module is cut or probed, and each one runs
 * marked as loaded, with one line after its own text. A record made so says
 * which files each test loaded, and nothing about what in them ran, so a
 * change to a file selects every test that loaded it. Nothing walks under it:
 * the walks below refuse it.
 */
export type InstrumentMode = 'presence' | 'entries' | 'loads';

/** The modes that cut a module into regions. */
export type WalkMode = Exclude<InstrumentMode, 'loads'>;

/**
 * What kind of region a probe stands in front of, named for the construct that
 * opens it: `module` a module's top level, `function` a function body, `branch`
 * an if statement's then or else, `continuation` the statements after an if,
 * switch, loop or try, `resume` where an await returns, `loop` a loop body,
 * `case` a switch clause, default included, and `handler` a catch clause or a
 * finally block.
 */
export type BlockKind =
  | 'module'
  | 'function'
  | 'branch'
  | 'continuation'
  | 'resume'
  | 'loop'
  | 'case'
  | 'handler';

/**
 * One observed region.
 *
 * `name` and `path` are the two halves of identity that survive an edit above them;
 * `start` and `end` are offsets into the *original* source, which is what a diff
 * hunk lands on. A synthesized region — the `else` of a bare `if`, a `default`
 * nobody wrote — has no source, so its two offsets are equal. `owner` is the
 * nearest arrival region containing this one. It is absent only for the module
 * root, so widening from a changed decision to the precondition that governed it
 * never has to reconstruct containment from overlapping source spans.
 */
export interface Block {
  readonly ordinal: number;
  readonly kind: BlockKind;
  /** Ordinal of the enclosing arrival region; absent only on the module root. */
  readonly owner?: number;
  /** Identity of this region's own source, excluding the bodies its child regions own. */
  readonly digest: string;
  /** Declaration name path: `Cart/render/anon#0`, `applyTier/reduce.arg0`. */
  readonly name: string;
  /** Structural path inside that declaration: `if#0/else`, `switch#1/case#2`. */
  readonly path: string;
  readonly start: number;
  readonly end: number;
  /** A branch's: the span of the condition of the `if` it is a side of, and the value of it that takes the branch. */
  readonly guard?: { readonly start: number; readonly end: number; readonly taken: boolean };
}

/**
 * The nearest of `from` and the regions around it, read up each one's
 * `owner`, that `stops` accepts: the module root when nothing on the way does.
 * The walk is the one rule for a region's enclosing declaration, whatever
 * holds the blocks: `owner` reads the region a block names as its owner.
 */
export function nearestOwning<Region>(from: Region, stops: (region: Region) => boolean, owner: (region: Region) => Region | undefined): Region {
  let at = from;
  while (!stops(at)) {
    const next = owner(at);
    if (next === undefined) return at;
    at = next;
  }
  return at;
}

export interface Spliced {
  /** The source with every probe in place, and the header when a module id was given. */
  readonly code: string;
  /** Where the header goes, or starts, in `code`: after the prologue and every probe in front of it. */
  readonly headerAt: number;
  /** Identity of the source the offsets are into. */
  readonly sourceDigest: string;
  readonly blocks: readonly Block[];
  /** Whether `code` imports or exports: `false` is a script, which takes nothing by `import`. */
  readonly module: boolean;
}

/** The addon, which is the only instrumenter: no addon is an error, never an uninstrumented run. */
export function instrumenter(): NativeScanner {
  const addon = native();
  if (addon === undefined) {
    throw new Error(`instrument: the native addon is required and did not load: ${nativeRefusal()}`);
  }
  return addon;
}

/** The addon's answer: one column per block field, in ordinal order. */
export interface NativeInstrumented {
  readonly code: string;
  readonly headerAt: number;
  readonly sourceDigest: string;
  /** Positions in {@link KINDS}. */
  readonly kinds: Uint8Array;
  /** `0xffffffff` on the module root, which has no owner. */
  readonly owners: Uint32Array;
  readonly starts: Uint32Array;
  readonly ends: Uint32Array;
  /** `0xffffffff` on a block that is no branch. */
  readonly guardStarts: Uint32Array;
  readonly guardEnds: Uint32Array;
  /** `1` where the condition's `true` takes the branch. */
  readonly guardTakes: Uint8Array;
  readonly names: readonly string[];
  readonly paths: readonly string[];
  readonly digests: readonly string[];
  readonly module: boolean;
}

/** The addon numbers kinds in this order; `walk.rs` declares the same. */
const KINDS: readonly BlockKind[] = [
  'module',
  'function',
  'branch',
  'continuation',
  'resume',
  'loop',
  'case',
  'handler',
];

/** The addon's answer for a transformed text: `native/instrument/src/place.rs`. */
export interface NativePlaced {
  readonly instrumented: NativeInstrumented;
  readonly mappings: string;
  readonly carried: string | null;
}

const NONE = 0xffffffff;

/** ES2024, on every Node this package supports and in no `lib` it compiles against. */
type WellFormed = string & { isWellFormed(): boolean };

/**
 * The addon's walk, or nothing when the source cannot be instrumented.
 *
 * Two sources cannot: one that does not parse, and one holding a lone
 * surrogate. The second never crosses, because the boundary would replace it
 * and every offset after it would describe a different string. Neither is a
 * guess, and both leave the module uninstrumented.
 *
 * No addon is an error rather than an uninstrumented module: every module would
 * be one, and a run that records nothing would look like a run in which nothing
 * ran. The refusal the loader kept names the package or the `dlopen` message.
 *
 * A walk that panics is an error too, and names the file it panicked on: the
 * addon returns the panic instead of aborting, so the test file that loaded
 * this module fails and the worker running it goes on to the next.
 *
 * With a `module`, the text carries the header that reports under that id, at
 * `headerAt`; without one it carries the probes alone.
 */
export function spliced(source: string, file: string, mode: WalkMode, module?: string): Spliced | undefined {
  const addon = instrumenter();
  if (!(source as WellFormed).isWellFormed()) return undefined;

  let answer: ReturnType<typeof addon.instrument>;
  try {
    answer = addon.instrument(source, file, mode === 'entries', module);
  } catch (error) {
    throw new Error(`instrument: the native walk failed on ${file}: ${(error as Error).message}`, { cause: error });
  }
  if (answer === null) return undefined;

  return columns(answer);
}

/** A text some other transform wrote, with the probes of the regions it came from. */
export interface Placed extends Spliced {
  /** The map from `code` back to the transformed text. */
  readonly mappings: string;
  /**
   * With `carry`, the composed map's `mappings` moved onto `code`: its sources
   * and names as they were, each column past the probes in front of it.
   */
  readonly carried?: string;
}

/**
 * The regions of `authored`, numbered, named and digested as {@link spliced}
 * cuts them, with their probes in `transformed` where `mappings` — the composed
 * map from it to its sources, `authored` being number `source` — carries them.
 * With `carry`, the answer holds that map moved onto the probed text, for a
 * runner no bundler composes maps for.
 */
export function placed(
  authored: string,
  transformed: string,
  map: { readonly file: string; readonly mappings: string; readonly source: number },
  mode: WalkMode,
  module: string,
  carry = false,
): Placed | undefined {
  const addon = instrumenter();
  if (!(authored as WellFormed).isWellFormed() || !(transformed as WellFormed).isWellFormed()) return undefined;
  let answer: NativePlaced | null;
  try {
    answer = addon.place(authored, transformed, map.file, map.mappings, map.source, mode === 'entries', module, carry);
  } catch (error) {
    throw new Error(`instrument: the native walk failed on ${map.file}: ${(error as Error).message}`, { cause: error });
  }
  if (answer === null) return undefined;
  return {
    ...columns(answer.instrumented),
    mappings: answer.mappings,
    ...(answer.carried === null ? {} : { carried: answer.carried }),
  };
}

function columns(answer: NativeInstrumented): Spliced {
  const blocks: Block[] = [];
  for (let ordinal = 0; ordinal < answer.starts.length; ordinal++) {
    const owner = answer.owners[ordinal]!;
    const guarded = answer.guardStarts[ordinal]!;
    blocks.push({
      ordinal,
      kind: KINDS[answer.kinds[ordinal]!]!,
      ...(owner === NONE ? {} : { owner }),
      digest: answer.digests[ordinal]!,
      name: answer.names[ordinal]!,
      path: answer.paths[ordinal]!,
      start: answer.starts[ordinal]!,
      end: answer.ends[ordinal]!,
      ...(guarded === NONE ? {} : { guard: { start: guarded, end: answer.guardEnds[ordinal]!, taken: answer.guardTakes[ordinal] === 1 } }),
    });
  }

  return {
    code: answer.code,
    headerAt: answer.headerAt,
    sourceDigest: answer.sourceDigest,
    blocks,
    module: answer.module,
  };
}
