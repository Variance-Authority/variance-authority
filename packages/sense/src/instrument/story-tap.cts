/**
 * Every visit a realm makes, in the order it made them: the root a story is
 * read from.
 *
 * The engine in [`probe-log.cts`](probe-log.cts) answers *has this execution
 * been here*. A story asks *in what order*, of one case at a time, so the tap
 * is a second root in front of the engine, not a mode of it: the engine reads
 * out what it would have without the tap, and the tape is written beside it.
 *
 * The tape holds no depth and no stack: what an `await` resumes shows where it
 * ran. Returns are kept beside it, as {@link Tape.exits}. {@link createTap} is
 * also sent to a page as text, with what it closes over: see `story/page.ts`.
 */

import probeLog = require('./probe-log.cjs');
import storyHandOver = require('./story-hand-over.cjs');
import storyParts = require('./story-parts.cjs');
import type storyEvidence = require('./story-evidence.cjs');
import type { ModuleId } from './index.js';

type Engine = ReturnType<typeof probeLog.createEngine>;
type Evidence = ReturnType<typeof storyEvidence.createEvidence>;

/** What a tape holds since its last reset; see {@link Tap.read}. */
interface Tape {
  readonly tape: Int32Array;
  readonly taped: number;
  readonly visits: number;
  readonly at: readonly number[];
  readonly keys: readonly string[];
  /** Each note: how many visits were taped before it, the bucket it was said in, and the text. */
  readonly notes: readonly (readonly [at: number, key: string, text: string])[];
  /**
   * Each test line a statement of the case ran at: how many visits were taped
   * before it, the bucket, the line, and `1` where the line is a hook's. A
   * line is not a note; one is kept per stretch of the tape, so the tape
   * bounds them.
   */
  readonly lines: readonly (readonly [at: number, key: string, line: number, said: number, hook?: 1])[];
  /**
   * Each return of a function, in pairs: how many visits were taped before it,
   * and the realm's index of the function's region. A throw is none, and a
   * live head keeps none.
   */
  readonly exits?: readonly number[];
  /** Call evidence taken as functions finish, even after the route has filled. */
  readonly evidence?: Evidence['read'] | undefined;
  /** Notes past any {@link NOTE_LIMIT}, counted and not kept. */
  readonly unnoted: number;
  /**
   * What each module held when it last ran, by module. A module runs once, when
   * it loads, and the cases that go through it run after: a reset keeps these.
   */
  readonly held: ReadonlyMap<ModuleId, string>;
  readonly rows: { readonly ids: readonly ModuleId[]; readonly counts: readonly number[]; readonly bases: readonly number[] };
  /**
   * The clock every {@link TICK} taped visits, at each segment's start and when
   * the tape is read, in pairs: how many visits were taped before the tick, and
   * `performance.now` then. A test's tap keeps no stamp a visit, which would
   * cost a clock read each; these let a reader tell how long a stretch of the
   * tape took to the nearest few hundred visits.
   */
  readonly ticks?: readonly number[];
}

interface Tap {
  /** What the realm's `__VA__` is set to. */
  readonly root: object;
  /** The engine behind it, which records presence as it would without the tap. */
  readonly engine: Engine;
  /**
   * The tape since the last reset: `taped` entries of `tape`, `visits` hits in
   * all, and at each `at[i]` the bucket `keys[i]` began. `visits` greater than
   * `taped` is a tape that stopped, never one that was empty.
   */
  read(): Tape;
  /** Put `text` on the tape where the realm is now, in the case running now. */
  note(text: string): void;
  /** Put what a test line changed on its page on the tape as {@link note} does, kept apart so a page never crowds out what the code said. */
  notePage(text: string): void;
  /** Have the tape keep when each turn of the realm began, read off `clock`. */
  stampWith(clock: () => number): void;
  /** Put `text` after every turn begun and line cut by `time` on that clock; without one, as {@link Tap.note}. */
  noteAt(time: number, text: string): void;
  /**
   * Have `drain` said before each line opens, `opens` true where it is a test
   * line and false where it is a hook's, and false when a case's body settles:
   * what it notes then lands on the line that caused it. The last one given is
   * the one called.
   */
  drainWith(drain: (opens: boolean) => void): void;
  /** Say the running case's body has settled: its last line hears what it changed. */
  settle(): void;
  /** Ask the namers in `scope`'s kind array, as it holds them then, what each object is. */
  nameIn(scope: object): void;
  /** Start the tape again, keeping what the realm registered and the refs it gave. */
  reset(): void;
  /**
   * A live tap's: the part of the tape bucket `key` ran since it was last
   * taken, as a tape of its own, and let go of. A test's tap answers an empty
   * tape; its cases are read by {@link Tap.read}.
   */
  take(key: string): Tape & { readonly stamps?: Float64Array; readonly end?: number };
  /** How many visits and notes the tap holds now, of every bucket not yet taken. */
  holding(): { visits: number; notes: number };
}

/** How many visits one tape holds before it stops taping. */
const TAPE_LIMIT = 1 << 24;

/** How many taped visits apart a test's tap reads the clock: a power of two, so the test is a mask. */
const TICK = 256;

/**
 * How many notes one tape keeps of what the code said, and as many again of
 * what its regions were handed, of its frames and of what changed on its page;
 * and how many characters of each.
 */
const NOTE_LIMIT = 4096;
const NOTE_LENGTH = 240;

/**
 * A root in front of `engine` that tapes every visit.
 *
 * @param limit How many visits the tape keeps between resets. Past it the tape
 * stops and counts, and the engine goes on recording presence.
 * @param live Whether the tap is a live head's. A live run shows what its
 * functions were handed and nothing a module keeps, and it keeps each bucket's
 * part apart, to be {@link Tap.take | taken} when the bucket's journey is
 * told: a head that serves for weeks, never idle, holds what is open and
 * nothing it already told: see [`story-parts.cts`](story-parts.cts). Its limits
 * then bound each part, `limit` its visits, not uptime.
 */
function createTap(engine: Engine, limit: number, live = false, evidence?: Evidence): Tap {
  // A probe skips a region only when its gate byte and the passing byte are
  // both set. The tap's passing byte is zero, and so are its `n` and `l`, so
  // every hit reaches `g`, which tapes it and hands it to the engine's `g`.
  const inner = engine.root;
  const pass = new Uint8Array(1);
  const empty = new Int32Array(0);

  // One entry per row the engine made, in the order it made them, each with
  // the base it gave the row's regions, so the bases ascend. A module that
  // registers again with another count is a new row with a new base, as it is
  // in the engine; one that registers again unchanged is the row it had, and
  // the probes the tap made for it, by the row's base.
  const rowIds: ModuleId[] = [];
  const rowCounts: number[] = [];
  const rowBases: number[] = [];
  const known = new Map<number, ReturnType<Engine['probes']>>();

  let tape = new Int32Array(1 << 12);
  let taped = 0;
  let visits = 0;
  // Where the bucket changed, and which bucket it changed to.
  let at: number[] = [];
  let keys: string[] = [];
  let seen = -1;
  let notes: [number, string, string][] = [];
  let unnoted = 0;
  // How many notes each kind put on the tape: what a region was handed, the
  // browser reported of its frames, or changed on the page, never crowds out
  // what the code said.
  let kept = { spoken: 0, handed: 0, framed: 0, paged: 0, gave: 0 };
  // Whether one more note of a kind fits its share, counted there if it does and as unnoted if not.
  const open = (kind: keyof typeof kept): boolean => kept[kind] < NOTE_LIMIT;
  const room = (kind: keyof typeof kept): boolean => (open(kind) ? ((kept[kind] += 1), true) : ((unnoted += 1), false));
  // Every test line, and how many notes there were at the last one: a line
  // nothing followed, visit or note, gives way to the next.
  type Line = [at: number, key: string, line: number, said: number, hook?: 1];
  let lines: Line[] = [];
  // Whether the next write is the module's own probe, which follows `e`.
  let rooting = false;
  // What has more to say about the line that is ending; see `drainWith`.
  let drain: ((opens: boolean) => void) | undefined;
  // Once a clock is given: where each turn began on the tape and when, in
  // pairs, and when each line was cut; see `noteAt`.
  let clock: (() => number) | undefined;
  let turns: number[] = [];
  let cutAt: number[] = [];
  let turning = false;
  // Captured before a test can fake it; see `Tape.ticks`.
  const now = typeof performance === 'object' ? performance.now.bind(performance) : Date.now.bind(Date);
  let ticks: number[] = [];

  // Made only when live; a page sent this function's source is sent `storyParts` beside it.
  const parts = live ? storyParts.createParts(engine, limit, { ids: rowIds, bases: rowBases }) : undefined;

  // A note stands on the step of the visit taped before it; one given `step`, on the step marked under that key.
  const put = (text: string, step?: string): string => {
    const line = text.length > NOTE_LENGTH ? `${text.slice(0, NOTE_LENGTH - 1)}…` : text;
    // Where an async scope decides the bucket, ask it, as a probe would
    // before it writes: a note said in a case's continuation is the case's.
    if (parts !== undefined) parts.note(line, step);
    else {
      inner.s?.();
      if (step === undefined) notes.push([taped, engine.current().key, line]);
      else {
        const at = handOver.stepAt(step);
        // A visit the tape did not keep has no step to stand on.
        if (at === 0) {
          unnoted += 1;
          return line;
        }
        const index = storyParts.placeOf(notes, at);
        notes.splice(index, 0, [at, engine.current().key, line]);
        for (const cut of lines) if (cut[3] > index || (cut[3] === index && cut[0] > at)) cut[3] += 1;
      }
    }
    return line;
  };

  // What each row's regions hand over, said through `put`.
  const handOver = storyHandOver.createHandOver(engine, parts, {
    put,
    room,
    open,
    unnote: () => void (unnoted += 1),
    // Every visit is kept until the tape fills, so one was dropped exactly when the counts part.
    step: () => (taped === visits ? taped : 0),
    returned: evidence === undefined ? undefined : (entry) => {
      if (inner.v === 0) evidence.returned(entry);
    },
    handed: evidence === undefined ? undefined : (entry, names, values) => {
      if (inner.v === 0) evidence.handed(entry, names, values);
    },
  });

  const record = (entry: number): void => {
    if (parts !== undefined) return parts.tape(entry);
    if (!turning && clock !== undefined) {
      turning = true;
      turns.push(taped, clock());
      queueMicrotask(() => (turning = false));
    }
    const activation = inner.a;
    if (activation !== seen) {
      seen = activation;
      at.push(taped);
      const key = engine.current().key;
      keys.push(key);
      evidence?.use(key);
      // A segment's start is the end of the one before it, so every segment's last visit has a clock after it. Segments
      // that start at one place, as cases switching on a full tape do, keep the latest.
      if (ticks[ticks.length - 2] === taped) ticks[ticks.length - 1] = now();
      else ticks.push(taped, now());
    }
    evidence?.visit(entry);
    visits += 1;
    if (taped >= limit) return;
    if (taped === tape.length) {
      const grown = new Int32Array(Math.min(tape.length * 2, limit));
      grown.set(tape);
      tape = grown;
    }
    if ((taped & (TICK - 1)) === 0 && ticks[ticks.length - 2] !== taped) ticks.push(taped, now());
    tape[taped] = entry;
    taped += 1;
  };

  const root = {
    // The engine moves `a`, `s` and `v`, so they are read through getters: slower than fields, which only a story pays.
    get a(): number {
      return inner.a;
    },
    get s(): (() => void) | null {
      return inner.s;
    },
    get v(): number {
      return inner.v;
    },
    n: 0,
    l: 0,
    L: empty,
    g(entry: number): void {
      // A row's base is a visit only from the module's own probe, which writes
      // it just after raising the depth. Any other is a probe logging its
      // module's root into a bucket that has not held it that way yet.
      if (!handOver.asking() && (rooting || !known.has(entry & 0x7fffffff))) record(entry);
      rooting = false;
      inner.g(entry);
    },
    r(id: ModuleId, count: number, owners?: readonly number[]) {
      const registered = inner.r(id, count);
      let probes = known.get(registered.b);
      if (probes === undefined) {
        if (owners !== undefined) evidence?.register(registered.b, owners);
        probes = engine.probes(root, registered.f, registered.s, registered.b, pass, handOver.handing(id, registered.b));
        known.set(registered.b, probes);
        rowIds.push(id);
        rowCounts.push(count);
        rowBases.push(registered.b);
      }
      return probes;
    },
    e(): void {
      inner.e();
      rooting = true;
    },
    x(): void {
      inner.x();
    },
    // A module marked loaded is a visit to its own region, as the header's is.
    m(id: ModuleId, count = 1): void {
      if (inner.s !== null) inner.s();
      const { s: flags, b: base } = root.r(id, count);
      if ((flags[0]! & 2) === 0) {
        flags[0] = flags[0]! | 2;
        rooting = true;
        root.g(base | -2147483648);
      }
    },
    // A cut is not a visit: it opens what the code entered next, and one that
    // nothing followed, visit or note, gives way to the next.
    // A hook's cut says so, as the cut test file marks it.
    // FIXME: under `sequence.hooks: 'parallel'` hooks' lines interleave as they ran.
    c(line: number, _file?: string, hook?: boolean): void {
      drain?.(hook !== true);
      inner.c(line);
      inner.s?.();
      const key = engine.current().key;
      const cut: Line = hook === true ? [taped, key, line, notes.length, 1] : [taped, key, line, notes.length];
      const last = lines[lines.length - 1];
      if (last !== undefined && last[0] === taped && last[1] === key && last[3] === notes.length) lines[lines.length - 1] = cut;
      else lines.push(cut);
      if (clock !== undefined) cutAt[lines.length - 1] = clock();
    },
  };

  const api: Tap = {
    root,
    engine,
    read() {
      return { tape, taped, visits, at, keys, notes, lines, exits: handOver.exits, evidence: evidence?.read, unnoted, held: handOver.held, rows: { ids: rowIds, counts: rowCounts, bases: rowBases }, ticks: [...ticks, taped, now()] };
    },
    note(text: string): void {
      if (parts !== undefined) {
        const into = parts.here();
        if (into !== undefined && parts.room(into, 'spoken')) put(text);
        return;
      }
      if (room('spoken')) put(text);
    },
    notePage(text: string): void {
      if (parts !== undefined) return api.note(text);
      if (room('paged')) put(text);
    },
    stampWith(given: () => number): void {
      clock = given;
    },
    noteAt(time: number, text: string): void {
      if (parts !== undefined || clock === undefined) return api.note(text);
      if (!room('framed')) return;
      put(text);
      // The first turn that began after `time` ran after it, and all that follow.
      let turn = 0;
      while (turn < turns.length && turns[turn + 1]! <= time) turn += 2;
      const note = notes.pop()!;
      note[0] = turn < turns.length ? turns[turn]! : taped;
      let index = storyParts.placeOf(notes, note[0]);
      // Nor after what a line cut after `time` said, at its position when no visit came between.
      for (const [line, cut] of lines.entries()) if (cutAt[line]! > time && cut[3] < index) index = cut[3];
      if (index < notes.length && notes[index]![0] < note[0]) note[0] = notes[index]![0];
      notes.splice(index, 0, note);
      for (const [line, cut] of lines.entries()) if (cut[3] > index || (cut[3] === index && cutAt[line]! > time)) cut[3] += 1;
    },
    drainWith(given: (opens: boolean) => void): void {
      drain = given;
    },
    settle(): void {
      drain?.(false);
    },
    nameIn(scope: object): void {
      handOver.nameIn(scope);
    },
    reset(): void {
      notes = [];
      handOver.reset();
      evidence?.reset();
      lines = [];
      unnoted = 0;
      kept = { spoken: 0, handed: 0, framed: 0, paged: 0, gave: 0 };
      taped = 0;
      visits = 0;
      at = [];
      keys = [];
      seen = -1;
      turns = [];
      cutAt = [];
      ticks = [];
    },
    take(key: string): ReturnType<Tap['take']> {
      const taken = parts?.take(key) ?? { tape: empty, visits: 0, at: [], keys: [], notes: [], unnoted: 0 };
      return { ...taken, taped: taken.tape.length, lines: [], held: new Map(), rows: { ids: rowIds, counts: rowCounts, bases: rowBases } };
    },
    holding() {
      return parts !== undefined ? parts.holding() : { visits: taped, notes: notes.length };
    },
  };
  Object.defineProperty(root, Symbol.for('variance-authority.test-selection.engine'), { value: engine });
  Object.defineProperty(root, Symbol.for('variance-authority.story.tap'), { value: api });
  return api;
}

/** The tap behind a realm's root, when the root is one. */
function tapOf(root: unknown): Tap | undefined {
  if (typeof root !== 'object' || root === null) return undefined;
  return (root as { [key: symbol]: Tap | undefined })[Symbol.for('variance-authority.story.tap')];
}

export = { createTap, tapOf, TAPE_LIMIT, TICK, NOTE_LIMIT, NOTE_LENGTH, PART_LIMIT: storyParts.PART_LIMIT, PART_NOTES: storyParts.PART_NOTES };
