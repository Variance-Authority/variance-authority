// compass: variance-authority.reach.story
/**
 * A live tap's parts: what each execution of a running head visited and was
 * handed, kept apart by bucket until the execution is told. See
 * [`story-tap.cts`](story-tap.cts), whose `live` switch keeps them, and whose
 * `take` hands one over.
 *
 * A head that serves for weeks is never idle, so a whole tape would grow with
 * uptime. A part holds one execution, is let go of once told, and is bounded
 * on its own: one chatty execution, or the process's own work, never silences
 * another.
 *
 * A page that tells its own executions keeps each one in a part too, and is
 * sent {@link createParts} as source: it closes over nothing but the constants
 * and helpers beside it and `story-bytes.cts`' `rowAt`.
 */

import storyBytes = require('../story/story-bytes.cjs');

/** What a part reads of the engine: the activation, the async scope, and the bucket now. */
interface Engine {
  readonly root: { readonly a: number; readonly s: (() => void) | null };
  current(): { readonly key: string };
}

/**
 * How many visits, and notes of each kind, one execution's part keeps: told,
 * at twelve bytes a visit, it fits the 1 MiB a watcher keeps of an execution.
 */
const PART_LIMIT = 30 << 10;
const PART_NOTES = 1024;
// The bytes a part's notes and the rows of the modules it entered take in the
// story's JSON, a note with its place and key, a row with its count, and each
// position another's work crossed it at, up to six characters: with the visits,
// base64 keeps the telling under the watcher's 1 MiB whatever script a note is
// written in and however many modules the execution entered.
const PART_TEXT_BYTES = 384 << 10;
// Counted by hand: a jsdom suite's realm loads this module and has no `TextEncoder`.
const utf8Length = (text: string): number => {
  let bytes = text.length;
  for (let at = 0; at < text.length; at += 1) {
    const unit = text.charCodeAt(at);
    // Two units of a pair are four bytes, each other unit past ASCII two or three.
    if (unit >= 0xd800 && unit <= 0xdbff && at + 1 < text.length && (text.charCodeAt(at + 1) & 0xfc00) === 0xdc00) {
      bytes += 2;
      at += 1;
    } else if (unit >= 0x80) bytes += unit >= 0x800 ? 2 : 1;
  }
  return bytes;
};
const encodedLength = (text: string): number => 12 + utf8Length(JSON.stringify(text));
// Where a note at tape position `at` goes among notes kept in order of position: after those already there.
const placeOf = (notes: readonly (readonly [number, ...unknown[]])[], at: number): number => {
  let index = notes.length;
  while (index > 0 && notes[index - 1]![0] > at) index -= 1;
  return index;
};

interface Part {
  tape: number[];
  // When each visit on the tape was made, in milliseconds since the epoch.
  stamps: number[];
  // What the monotonic clock is short of the wall clock by, read once as the part opened.
  opened: number;
  at: number[];
  keys: string[];
  visits: number;
  notes: [number, string, string][];
  unnoted: number;
  spoken: number;
  handed: number;
  bytes: number;
  // The rows of the modules it entered, which its story's header names.
  modules: Set<number>;
  // Whether the realm wrote to another bucket's part since this one's last visit.
  left: boolean;
  // The key of the segment its next kept visit opens, when the realm activated it since.
  opening: string | undefined;
  // Whether its last visit was not kept, so a note said now has no step to stand under.
  dropped: boolean;
  // Where the last entry to each function that marks its entry stood on the tape, 0 when the part did not keep it.
  steps: Map<string, number>;
}

/** One execution's part, as {@link Parts.take} hands it over. */
interface Taken {
  readonly tape: Int32Array;
  /** When each visit was made, in milliseconds since the epoch. */
  readonly stamps: Float64Array;
  /** When it was taken, on the clock its stamps are on. */
  readonly end: number;
  readonly visits: number;
  readonly at: readonly number[];
  readonly keys: readonly string[];
  readonly notes: readonly (readonly [at: number, key: string, text: string])[];
  readonly unnoted: number;
}

interface Parts {
  /** The part the realm writes to now, after its async scope has said; none for idle work. */
  here(): Part | undefined;
  /** Tape a visit into the part of the bucket now, counting what is past its limit. */
  tape(entry: number): void;
  /** Whether `into` has room for a note of `kind`, and kept the visit it would stand under, counting the note as said or as lost. */
  room(into: Part, kind: 'spoken' | 'handed'): boolean;
  /** Whether `into` would have room for a note of `kind`, counting nothing. */
  open(into: Part, kind: 'spoken' | 'handed'): boolean;
  /** Keep where the entry just taped stands, under `step`, for a note placed after it. */
  mark(step: string): void;
  /** Put `line` in the part now, while its notes' bytes allow: on the step last marked under `step` when given. */
  note(line: string, step?: string): void;
  /** The part of bucket `key` since it was last taken, and let go of. */
  take(key: string): Taken | undefined;
  /** How many visits and notes the parts not yet taken hold. */
  holding(): { visits: number; notes: number };
}

/** The modules a realm registered: each one's id, and the index its regions start at. */
interface Rows {
  readonly ids: readonly string[];
  readonly bases: readonly number[];
}

/**
 * Parts in front of `engine`, each keeping at most `limit` visits, and a visit
 * to a module of `rows` only while the module's row fits its text.
 *
 * A part left for another bucket's work and resumed says so with an empty
 * segment of nobody's, so its story counts the interleaving as a whole tape's
 * would.
 */
function createParts(engine: Engine, limit: number, rows: Rows): Parts {
  const inner = engine.root;
  // Captured before the app can fake either.
  const clock = typeof performance === 'object' ? performance.now.bind(performance) : Date.now.bind(Date);
  const wall = Date.now.bind(Date);
  const parts = new Map<string, Part>();
  // The part the realm writes to now, and the last one it wrote to that was not idle.
  let part: Part | undefined;
  let last: Part | undefined;
  let open = 0;
  let seen = -1;
  const partOf = (key: string): Part | undefined => {
    if (key === '') return undefined;
    let found = parts.get(key);
    if (found === undefined) {
      found = { tape: [], stamps: [], opened: wall() - clock(), at: [], keys: [], visits: 0, notes: [], unnoted: 0, spoken: 0, handed: 0, bytes: 0, modules: new Set(), left: false, opening: undefined, dropped: false, steps: new Map() };
      parts.set(key, found);
    }
    return found;
  };
  const here = (): Part | undefined => {
    inner.s?.();
    return partOf(engine.current().key);
  };

  return {
    here,
    tape(entry: number): void {
      if (inner.a !== seen) {
        seen = inner.a;
        const key = engine.current().key;
        part = partOf(key);
        if (part === undefined) return;
        if (last !== undefined && last !== part) last.left = true;
        last = part;
        part.opening = key;
      }
      if (part === undefined) return;
      part.visits += 1;
      part.dropped = true;
      if (part.tape.length >= limit) return;
      // Resumed after another's work: the position it resumes at takes up to six bytes in the header.
      const resumed = part.opening !== undefined && part.left && part.at.length > 0;
      if (resumed && part.bytes + 6 > PART_TEXT_BYTES) return;
      const row = storyBytes.rowAt(rows.bases, entry & 0x7fffffff);
      if (!part.modules.has(row)) {
        // A row is its id, a count of at most ten digits, two brackets and two commas.
        const bytes = encodedLength(rows.ids[row]!) + 2;
        if (part.bytes + bytes > PART_TEXT_BYTES) return;
        part.bytes += bytes;
        part.modules.add(row);
      }
      // A segment opens with the first visit kept, so a part keeping none no longer grows with uptime.
      if (part.opening !== undefined) {
        if (resumed) part.bytes += 6;
        part.at.push(...Array<number>(resumed ? 2 : 1).fill(part.tape.length));
        part.keys.push(...(resumed ? ['\u0000elsewhere', part.opening] : [part.opening]));
        part.left = false;
        part.opening = undefined;
      }
      part.tape.push(entry);
      part.stamps.push(part.opened + clock());
      part.dropped = false;
      open += 1;
    },
    room(into: Part, kind: 'spoken' | 'handed'): boolean {
      if (!this.open(into, kind)) {
        into.unnoted += 1;
        return false;
      }
      into[kind] += 1;
      return true;
    },
    open(into: Part, kind: 'spoken' | 'handed'): boolean {
      return !into.dropped && into[kind] < PART_NOTES;
    },
    mark(step: string): void {
      const into = here();
      if (into !== undefined) into.steps.set(step, into.dropped ? 0 : into.tape.length);
    },
    note(line: string, step?: string): void {
      const into = here();
      if (into === undefined) return;
      const bytes = encodedLength(line);
      const at = step === undefined ? into.tape.length : (into.steps.get(step) ?? 0);
      if (into.bytes + bytes > PART_TEXT_BYTES || (step !== undefined && at === 0)) {
        into.unnoted += 1;
        return;
      }
      into.bytes += bytes;
      into.notes.splice(placeOf(into.notes, at), 0, [at, engine.current().key, line]);
    },
    take(key: string): Taken | undefined {
      const taken = parts.get(key);
      parts.delete(key);
      if (taken === part) [part, seen] = [undefined, -1];
      if (taken === last) last = undefined;
      if (taken === undefined) return undefined;
      open -= taken.tape.length;
      const { tape, stamps, opened, left, at, keys, visits, notes, unnoted } = taken;
      // Left and never resumed: what came after its last visit crossed another's work.
      if (left && at.length > 0) {
        at.push(tape.length);
        keys.push('\u0000elsewhere');
      }
      return { tape: Int32Array.from(tape), stamps: Float64Array.from(stamps), end: opened + clock(), visits, at, keys, notes, unnoted };
    },
    holding() {
      let notes = 0;
      for (const taken of parts.values()) notes += taken.notes.length;
      return { visits: open, notes };
    },
  };
}

// The constants and helpers `createParts` closes over, for a page that is sent its source: see `story/page.ts`.
export = { createParts, PART_LIMIT, PART_NOTES, PART_TEXT_BYTES, utf8Length, encodedLength, placeOf };
