// compass: variance-authority.reach.story
/**
 * What a region hands the story, beside the visits [`story-tap.cts`](story-tap.cts) tapes.
 * The walk's `__vaL&&__vaL(region, "a,b", a, b)` at a function's or module's first region is a
 * `handed` or `holds` note; a named function's own `return` and `throw` pass through
 * `(__vaL||__vaT)(region, "<add", value)` on every run, and a story notes `gave add=2` or
 * `threw add=RangeError 'no *'`, each value once a case, up to {@link GAVE_LIMIT} a function. A value a
 * guard tests that no parameter holds passes through `__vaP(region, "=base@4", base)` where the guard
 * reads it, and a story notes `returned base@4=ref1 Object` on the step its function's entry marked,
 * each class once an entry, so a guard in a loop notes what reached it, not every pass.
 * Spelling is [`story-handed.cts`](story-handed.cts)'s. A page is sent {@link createHandOver}
 * as source, after {@link GAVE_LIMIT} and `createHanded`: see `story/page.ts`.
 */

/** How many values one function's `return` and `throw` give a case's story, each once; the rest are counted. */
const GAVE_LIMIT = 8;

/** What the tap lends the hand-over: where a note goes, and whether a kind of note has room. */
interface Saying {
  /** Put `text` on the step of the visit taped before it, or, given `step`, on the step marked under that key. */
  put(text: string, step?: string): string;
  room(kind: 'handed' | 'gave'): boolean;
  /** Count a note that was not kept. */
  unnote(): void;
  /** The step the last visit stands on: how many visits were taped before it, 0 when the tape dropped one. */
  step(): number;
}

/** The notes `engine`'s rows hand over, said through `saying`; `parts` where the tap is a live head's. */
function createHandOver(engine: Engine, parts: Parts | undefined, saying: Saying) {
  // Every object a region handed over, by identity, for as long as the realm
  // holds it: refs outlive a reset, so a module's bindings, held once when it
  // ran, still name what a later case is handed.
  const handed = storyHanded.createHanded();

  // Where the last entry to each function that marks its entry stood on the tape, 0 when the tape did not keep it,
  // by module and the function's own region.
  let steps = new Map<string, number>();

  // What each module held when it last ran: a reset keeps it.
  const held = new Map<ModuleId, string>();

  // Whether the tap is asking a framework about a value or a call. Its answer may be instrumented code, as a linked
  // package's is: that code runs for the tap and not for the case, and told, it would be asked about in turn, without end. The
  // engine still hears it: a probe marks its module logged before it writes.
  let asking = false;

  // What a row's regions hand over: the names the walk wrote, and their values. A `return` or a `throw` (`<`, `!`)
  // is answered with its value, which the code goes on with.
  const handing =
    (module: ModuleId) =>
    (region: number, names: string, ...values: unknown[]): unknown => {
      if (asking) return values[0];
      asking = true;
      try {
        const mark = names.charCodeAt(0);
        if (mark === 60 || mark === 33) gave(module, region, names, values[0]);
        else if (mark === 61) passed(module, region, names, values[0]);
        else hand(module, region, names, values);
      } finally {
        asking = false;
      }
      return values[0];
    };

  // Each value a function gave back in a case, once, up to {@link GAVE_LIMIT} a function; the rest are counted.
  // TODO: a live tap (a journey's server, a page told by hand) keeps no case's values apart, so it says none; #2408.
  let given = new Map<string, Set<string>>();
  const gave = (module: ModuleId, region: number, names: string, value: unknown): void => {
    try {
      const said = parts === undefined ? handed.gave(value, names[0] === '!') : undefined;
      if (said === undefined) return;
      const line = `${names[0] === '!' ? 'threw' : 'gave'} ${names.slice(1)}=${said}`;
      engine.root.s?.();
      const key = `${engine.current().key}\0${module}\0${region}`;
      const seen = given.get(key) ?? given.set(key, new Set()).get(key)!;
      if (seen.has(line)) return;
      if (seen.size >= GAVE_LIMIT) return saying.unnote();
      seen.add(line);
      if (saying.room('gave')) saying.put(line);
    } catch {
      // What the story could not say never reaches the code that said it.
    }
  };

  // The guard sites and classes each function's last entry passed through, by the step it marked: a site notes a class
  // once an entry.
  let passing = new Map<string, Set<string>>();
  const passed = (module: ModuleId, region: number, site: string, value: unknown): void => {
    const step = `${module}\0${region}`;
    const seen = passing.get(step) ?? passing.set(step, new Set()).get(step)!;
    let key: string;
    try {
      key = `${site}\0${kindOf(value)}`;
    } catch {
      // A revoked proxy answers no question: what the story could not say never reaches the code that said it.
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    hand(module, region, site, [value]);
  };

  const hand = (module: ModuleId, region: number, names: string, values: readonly unknown[]): void => {
    // `^` hands the function itself first: asked before the room is, so a render the tape has no room for is still counted.
    const at = names.charCodeAt(0) === 64 ? 1 : 0;
    const own = names[at] === '^';
    const rendering = own ? handed.rendering(values[0]) : '';
    if (own) names = names.slice(0, at) + names.slice(at + 1);
    // A function that hands what a call returned marks its entry's step first, whatever room is left.
    if (at === 1) {
      passing.delete(`${module}\0${region}`);
      if (parts !== undefined) parts.mark(`${module}\0${region}`);
      else steps.set(`${module}\0${region}`, saying.step());
      names = names.slice(1);
      if (names === '') return;
    }
    // Past the limit no value is read: a hot function pays for the count and the question above.
    if (parts !== undefined) {
      const into = parts.here();
      if (region === 0 || into === undefined || !parts.room(into, 'handed')) return;
    } else if (!saying.room('handed')) return;
    try {
      // A name marked `=` is a guard site's, a value no parameter holds where the guard reads it,
      // `returned parts@4=ref1 Array(3)`, on the step its function's entry marked.
      if (names.startsWith('=')) saying.put(`returned ${handed.said([names.slice(1)], values).join(', ')}`, `${module}\0${region}`);
      else if (region !== 0) saying.put(`handed ${rendering}${handed.said(names.split(','), own ? values.slice(1) : values).join(', ')}`);
      else held.set(module, saying.put(`holds ${handed.said(names.split(','), values).join(', ')}`));
    } catch {
      // What the story could not say never reaches the code that said it.
    }
  };

  return {
    /** The function a row's probes hand over through. */
    handing,
    /** Whether the tap is asking a framework now: what it runs then is not the case's visit. */
    asking: (): boolean => asking,
    /** Where the last entry marked under `step` stood on the tape, 0 when the tape did not keep it. */
    stepAt: (step: string): number => steps.get(step) ?? 0,
    held: held as ReadonlyMap<ModuleId, string>,
    nameIn: (scope: object): void => handed.nameIn(scope),
    /** Start a case again: refs, and what each module held, outlive it. */
    reset(): void {
      steps = new Map();
      given = new Map();
      passing = new Map();
    },
  };
}

/**
 * The class a value passing a guard site is noted once an entry by, as the values reader tells classes apart: zero, a
 * negative, a positive or `NaN`; an empty string or another; an array by none, one or more elements; an object by its
 * constructor's name.
 */
function kindOf(value: unknown): string {
  switch (typeof value) {
    case 'number':
      return value === 0 ? '0' : value < 0 ? 'neg' : value > 0 ? 'num' : 'NaN';
    case 'string':
      return value === '' ? "''" : 'str';
    case 'bigint':
      return value === 0n ? '0n' : 'bigint';
    case 'boolean':
      return String(value);
    case 'object':
      if (value === null) return 'null';
      if (Array.isArray(value)) return `Array(${Math.min(value.length, 2)})`;
      return `object ${(Object.getPrototypeOf(value) as { constructor?: { name?: unknown } } | null)?.constructor?.name}`;
    default:
      return typeof value;
  }
}

export = { createHandOver, GAVE_LIMIT };

import storyHanded = require('./story-handed.cjs');
import type probeLog = require('./probe-log.cjs');
import type storyParts = require('./story-parts.cjs');
import type { ModuleId } from './index.js';

type Engine = ReturnType<typeof probeLog.createEngine>;
type Parts = ReturnType<typeof storyParts.createParts>;
