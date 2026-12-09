/**
 * Every visit a realm makes, in the order it made them: the root a story is
 * read from.
 *
 * The engine in [`probe-log.cts`](probe-log.cts) answers *has this execution
 * been here*, and it is built so a probe that already answered costs two byte
 * reads. A story is a different question — *in what order* — and it is asked of
 * one case at a time, when somebody runs it with `VARIANCE_AUTHORITY_STORY=1`. So
 * it is not a mode of the engine. It is a second root in front of it, and the
 * emitted header does not change.
 *
 * ## How the probe is made to report every hit
 *
 * The probe is [`probe-set.cts`](probe-set.cts). It tests a region's gate byte
 * against the passing byte `p`, and skips when both are set. The tap makes
 * every module's probes with a `p` of zero, so no hit is ever skipped and every
 * one reaches the slow path. There the probe appends to `L` while `n < l`, and
 * calls the slow write `g` otherwise. The tap's `n` and `l` are zero, so
 * `g` receives every hit: the region's index across the realm, with the
 * evaluating bit. `g` puts it on the tape and hands it to the engine's own `g`,
 * which logs it as a first touch and compacts the repeats away.
 *
 * What the engine reads out is therefore the read-out it would have made
 * without the tap: the same regions, the same evaluating bits, the same rows.
 * A story run records the journey it would have recorded anyway, and the tape
 * is written beside it and never into it.
 *
 * ## Why these fields are accessors here
 *
 * `a`, `s` and `v` belong to the engine, which moves them when a case opens,
 * when a scope answers another bucket, and when a module starts evaluating. The
 * tap reads them through getters. [`index.ts`](index.ts) measures an accessor on
 * the root at ten times a data field, which is why the recording never has one;
 * a story is a run somebody asked to be slower in exchange for the order.
 *
 * ## Order, and nothing that looks like structure
 *
 * The tape is the order the probes fired in, in one realm. It holds no
 * entry-and-exit brackets, no depth and no stack: an `await` resumes a function
 * in the middle of somebody else's work, and the tape shows that as it
 * happened rather than nesting it under whoever was entered last.
 *
 * ## What the code said on the way
 *
 * A visit says where the case was, never with what. {@link Tap.note} puts a line
 * of text on the tape at the place it was said — a console line, an
 * announcement, a test's own Arrange/Act/Assert marker — so the reader of a
 * route sees the value next to the step that printed it. A note is not a
 * visit: it moves no bucket and the engine never sees it.
 *
 * [`story-listen.cts`](story-listen.cts) is how notes arrive. It installs one
 * function under `Symbol.for('variance-authority.story.note')` on the realm's global, which
 * `@variance-authority/event` and `@variance-authority/eyes` call when it is
 * there, and it wraps the realm's `console` so that every line the case prints
 * is also a note. The console still prints: the wrapper says the line to the
 * tape and hands it on unchanged. Both happen only in a realm that is recording
 * a story, which somebody asked for by name.
 *
 * ## What a region was handed
 *
 * The walk ends every function's first region, once its parameters are bound,
 * and every module, once its top level has run, with a call nobody answers:
 * `__vaL&&__vaL(region, "a,b", a, b)`. A path a guard of the function tests
 * one level below a parameter — `"o,o.constructor", o` — is named after the
 * parameters and handed no value: the tap reads it from its parameter, an own
 * data property up the prototype chain, never a getter or a proxy, and leaves
 * out one it cannot read that way. `__vaL` is the `V` a root hands a
 * module when it registers, and only the tap hands one over, so the values
 * reach a story and nothing else. Each call is a note — `handed c=ref1 Object,
 * tax=2` for a function, `holds cart=ref1 Object, Till=ref2 class Till` for a
 * module — said where the region was entered.
 *
 * A value is shown as it is when it is a primitive, and a string is cut. An
 * object is a ref and a word: the ref is its identity, the same wherever it is
 * handed, so a reader follows one value from a provider to its consumer, and
 * the word is what it is, read without calling any of its code. What it holds
 * is never shown. A framework that knows its own objects better names them: a
 * function it puts in the realm's `Symbol.for('variance-authority.story.kind')`
 * array is asked first, and the word it answers is the kind —
 * `@variance-authority/react/story` answers `react.memo` for a memo.
 *
 * ## Written to be sent as text
 *
 * {@link createTap} closes over everything it uses but {@link NOTE_LIMIT} and
 * {@link NOTE_LENGTH}, so a page that carries stories is sent its source with
 * the two constants before it: see `story/page.ts`.
 */

import probeLog = require('./probe-log.cjs');
import storyParts = require('./story-parts.cjs');
import type { ModuleId } from './index.js';

type Engine = ReturnType<typeof probeLog.createEngine>;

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
  /** Notes past any {@link NOTE_LIMIT}, counted and not kept. */
  readonly unnoted: number;
  /**
   * What each module held when it last ran, by module. A module runs once, when
   * it loads, and the cases that go through it run after: a reset keeps these.
   */
  readonly held: ReadonlyMap<ModuleId, string>;
  readonly rows: { readonly ids: readonly ModuleId[]; readonly counts: readonly number[]; readonly bases: readonly number[] };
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
function createTap(engine: Engine, limit: number, live = false): Tap {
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
  let kept = { spoken: 0, handed: 0, framed: 0, paged: 0 };
  // Whether one more note of a kind fits its share, counted there if it does and as unnoted if not.
  const room = (kind: keyof typeof kept): boolean => (kept[kind] < NOTE_LIMIT ? ((kept[kind] += 1), true) : ((unnoted += 1), false));
  // Every test line, and how many notes there were at the last one: a line
  // nothing followed, visit or note, gives way to the next.
  type Line = [at: number, key: string, line: number, said: number, hook?: 1];
  let lines: Line[] = [];
  const held = new Map<ModuleId, string>();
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

  // Made only when live; a page sent this function's source is sent `storyParts` beside it.
  const parts = live ? storyParts.createParts(engine, limit, { ids: rowIds, bases: rowBases }) : undefined;

  // Every object a region handed over, by identity, for as long as the realm
  // holds it: refs outlive a reset, so a module's bindings, held once when it
  // ran, still name what a later case is handed.
  const sightings = new WeakMap<object, { ref: string; kind?: string }>();
  let refs = 0;
  const describe = Function.prototype.toString;
  const KIND = Symbol.for('variance-authority.story.kind');
  let namers: { [KIND]?: unknown } | undefined;

  // What the realm's frameworks call an object, from the first namer that
  // answers. One that throws or answers anything but a word is passed over.
  const named = (value: object): string | undefined => {
    const asked = namers?.[KIND];
    if (!Array.isArray(asked)) return undefined;
    for (const namer of asked) {
      if (typeof namer !== 'function') continue;
      try {
        const kind: unknown = namer(value);
        if (typeof kind === 'string' && kind !== '') return kind;
      } catch {
        // A namer that cannot tell is not the story's failure.
      }
    }
    return undefined;
  };

  // What an object is, in a word, read without running any of its code: no getter, no `toString` of its own, no proxy
  // trap. Node is asked at run time, since this source is also sent to a page. FIXME: a page cannot tell, so runs it.
  const isProxy = globalThis.process?.getBuiltinModule?.('node:util').types.isProxy;
  const kindOf = (value: object): string => {
    const framed = named(value) ?? (isProxy?.(value) === true ? 'proxy' : undefined);
    if (framed !== undefined) return framed;
    try {
      if (typeof value === 'function') {
        const name = Object.getOwnPropertyDescriptor(value, 'name')?.value;
        const named = typeof name === 'string' && name !== '' ? ` ${name}` : '';
        return describe.call(value).startsWith('class') ? `class${named}` : `function${named}`;
      }
      if (Array.isArray(value)) return `Array(${value.length})`;
      const prototype = Object.getPrototypeOf(value) as object | null;
      if (prototype === null) return 'Object';
      const made = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value;
      const name = typeof made === 'function' ? Object.getOwnPropertyDescriptor(made, 'name')?.value : undefined;
      return typeof name === 'string' && name !== '' ? name : 'Object';
    } catch {
      return 'Object';
    }
  };

  const shown = (value: unknown): string => {
    if (typeof value === 'string') {
      const cut = value.length > 39 ? `${value.slice(0, 39)}…` : value;
      // One note is one line: a string's own line breaks are spelled.
      return `'${cut.replace(/\r/g, '\\r').replace(/\n/g, '\\n')}'`;
    }
    if (typeof value === 'bigint') return `${value}n`;
    if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return String(value);
    let sighting = sightings.get(value);
    if (sighting === undefined) {
      refs += 1;
      sighting = { ref: `ref${refs}` };
      sightings.set(value, sighting);
    }
    // A function's kind is its source's first word and its name, which do not change.
    if (typeof value !== 'function') return `${sighting.ref} ${kindOf(value)}`;
    sighting.kind ??= kindOf(value);
    return `${sighting.ref} ${sighting.kind}`;
  };

  const put = (text: string): string => {
    const line = text.length > NOTE_LENGTH ? `${text.slice(0, NOTE_LENGTH - 1)}…` : text;
    // Where an async scope decides the bucket, ask it, as a probe would
    // before it writes: a note said in a case's continuation is the case's.
    if (parts !== undefined) parts.note(line);
    else {
      inner.s?.();
      notes.push([taped, engine.current().key, line]);
    }
    return line;
  };

  // What a path one level below a binding holds, read the way `kindOf` reads: own data properties up the prototype
  // chain, never a getter and never through a proxy, so nothing of the object's own code runs. A property no link
  // holds is `undefined`, as the code reads it; one behind a getter or a proxy, or below a value that is no object,
  // is left out.
  const absent = Symbol('absent');
  const below = (named: readonly string[], values: readonly unknown[], path: string): { value: unknown } | typeof absent => {
    const dot = path.search(/[.[]/u);
    const key = path[dot] === '.' ? path.slice(dot + 1) : path.slice(dot + 1, -1);
    const object = (value: unknown): value is object => value !== null && (typeof value === 'object' || typeof value === 'function');
    let link = values[named.indexOf(path.slice(0, dot))];
    if (!object(link)) return absent;
    try {
      for (; object(link); link = Object.getPrototypeOf(link) as unknown) {
        if (isProxy === undefined || isProxy(link) === true) return absent;
        const own = Object.getOwnPropertyDescriptor(link, key);
        if (own !== undefined) return 'value' in own ? { value: own.value as unknown } : absent;
      }
      return { value: undefined };
    } catch {
      return absent;
    }
  };

  // What a row's regions hand over: the names the walk wrote, and their values.
  const handing =
    (module: ModuleId) =>
    (region: number, names: string, ...values: unknown[]): void => {
      // Past the limit nothing is read: a hot function pays for a count.
      if (parts !== undefined) {
        const into = parts.here();
        if (region === 0 || into === undefined || !parts.room(into, 'handed')) return;
      } else if (!room('handed')) return;
      try {
        const named = names.split(',');
        const said = named.slice(0, values.length).map((name, index) => `${name}=${shown(values[index])}`);
        // The rest are paths a guard tests below a binding, read here so the code never pays for them.
        for (const path of named.slice(values.length)) {
          const held = below(named, values, path);
          if (held !== absent) said.push(`${path}=${shown(held.value)}`);
        }
        if (region !== 0) put(`handed ${said.join(', ')}`);
        else held.set(module, put(`holds ${said.join(', ')}`));
      } catch {
        // What the story could not say never reaches the code that said it.
      }
    };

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
      keys.push(engine.current().key);
    }
    visits += 1;
    if (taped >= limit) return;
    if (taped === tape.length) {
      const grown = new Int32Array(Math.min(tape.length * 2, limit));
      grown.set(tape);
      tape = grown;
    }
    tape[taped] = entry;
    taped += 1;
  };

  const root = {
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
      if (rooting || !known.has(entry & 0x7fffffff)) record(entry);
      rooting = false;
      inner.g(entry);
    },
    r(id: ModuleId, count: number) {
      const registered = inner.r(id, count);
      let probes = known.get(registered.b);
      if (probes === undefined) {
        probes = engine.probes(root, registered.f, registered.s, registered.b, pass, handing(id));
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
    m(id: ModuleId): void {
      if (inner.s !== null) inner.s();
      const { s: flags, b: base } = root.r(id, 1);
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
      return { tape, taped, visits, at, keys, notes, lines, unnoted, held, rows: { ids: rowIds, counts: rowCounts, bases: rowBases } };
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
      let index = notes.length;
      while (index > 0 && notes[index - 1]![0] > note[0]) index -= 1;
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
      namers = scope as { [KIND]?: unknown };
    },
    reset(): void {
      notes = [];
      lines = [];
      unnoted = 0;
      kept = { spoken: 0, handed: 0, framed: 0, paged: 0 };
      taped = 0;
      visits = 0;
      at = [];
      keys = [];
      seen = -1;
      turns = [];
      cutAt = [];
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

export = { createTap, tapOf, TAPE_LIMIT, NOTE_LIMIT, NOTE_LENGTH, PART_LIMIT: storyParts.PART_LIMIT, PART_NOTES: storyParts.PART_NOTES };
