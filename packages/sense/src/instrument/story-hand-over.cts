// compass: variance-authority.reach.story
/**
 * What a region hands the story, beside the visits [`story-tap.cts`](story-tap.cts) tapes.
 * The walk's `__vaL&&__vaL(region, "a,b", a, b)` at a function's or module's first region is a
 * `handed` or `holds` note; a named function's own `return` and `throw` pass through
 * `(__vaL||__vaT)(region, "<add", value)` on every run, and a story notes `gave add=2` or
 * `threw add=RangeError 'no *'`, each value once a case, up to {@link GAVE_LIMIT} a function. A value a
 * guard tests that no parameter holds passes through `__vaP(region, "=base@4:9", base)` where the guard
 * reads it, and a story notes `returned base@4:9=ref1 Object` on the step of the entry that first passed
 * it, each value as it is said once a case, an object's ref aside, so a guard in a loop notes what reached
 * it, not every pass.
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
  /** Whether a note of `kind` would have room, counting nothing. */
  open(kind: 'handed'): boolean;
  /** Count a note that was not kept. */
  unnote(): void;
  /** The step the last visit stands on: how many visits were taped before it, 0 when the tape dropped one. */
  step(): number;
  returned?: ((entry: number) => void) | undefined;
  handed?: ((entry: number, names: string, values: readonly unknown[]) => void) | undefined;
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
  let exits: number[] = [];

  // What a row's regions hand over: the names the walk wrote, and their values. A `return` or a `throw` (`<`, `!`)
  // is answered with its value, which the code goes on with. A function's end without a value of its own (`.`,
  // which starts no name)
  // says only that it returned, as a `return` does before it gives.
  const handing =
    (module: ModuleId, base: number) =>
    (region: number, names: string, ...values: unknown[]): unknown => {
      if (asking) return values[0];
      const mark = names.charCodeAt(0);
      if (parts === undefined && (mark === 46 || mark === 60)) {
        saying.returned?.(base + region);
        const at = saying.step();
        if (at > 0) exits.push(at, base + region);
      }
      if (mark === 46) return values[0];
      asking = true;
      try {
        if (mark === 60 || mark === 62 || mark === 33) gave(module, region, names, values[0]);
        else if (mark === 61) passed(module, region, names, values[0]);
        else hand(module, base, region, names, values);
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

  // What each guard site passed in this case, as it is said with an object's ref aside: a site notes each once, on the
  // step of the entry that first passed it, and only when it was noted, so a value past the room is said in a later case.
  // A value the case has said takes no room: a loop that passes one value again and again leaves it for the next.
  let passing = new Set<string>();
  const passed = (module: ModuleId, region: number, site: string, value: unknown): void => {
    // Past the room no value is read; the pass is counted as lost.
    if (!open(region)) return void room(region);
    let said: string;
    try {
      said = handed.said([site.slice(1)], [value]).join(', ');
    } catch {
      // A revoked proxy answers no question: what the story could not say never reaches the code that said it.
      return;
    }
    const key = `${module}\0${region}\0${said.replace(/^([^=]*)=ref\d+ /u, '$1=')}`;
    if (passing.has(key) || !room(region)) return;
    passing.add(key);
    // `returned parts@4:7=ref1 Array(3)`, on the step its function's entry marked.
    saying.put(`returned ${said}`, `${module}\0${region}`);
  };

  // Whether a `handed` note has room; past it no value is read, so a hot function pays for the count and the question.
  const room = (region: number): boolean => {
    if (parts === undefined) return saying.room('handed');
    const into = parts.here();
    return region !== 0 && into !== undefined && parts.room(into, 'handed');
  };

  // Whether a `handed` note would have room, counting nothing.
  const open = (region: number): boolean => {
    if (parts === undefined) return saying.open('handed');
    const into = parts.here();
    return region !== 0 && into !== undefined && parts.open(into, 'handed');
  };

  const hand = (module: ModuleId, base: number, region: number, names: string, values: readonly unknown[]): void => {
    // `^` hands the function itself first: asked before the room is, so a render the tape has no room for is still counted.
    // `~` says a default ran before this: the note goes back on the step the entry marked, not on the last.
    const lead = names.charCodeAt(0);
    const at = lead === 64 || lead === 126 ? 1 : 0;
    const own = names[at] === '^';
    const rendering = own ? handed.rendering(values[0]) : '';
    if (own) names = names.slice(0, at) + names.slice(at + 1);
    // A function that hands what a call returned marks its entry's step first, whatever room is left.
    if (lead === 64) {
      if (parts !== undefined) parts.mark(`${module}\0${region}`);
      else steps.set(`${module}\0${region}`, saying.step());
      if (names === '@') return;
    }
    if (at === 1) names = names.slice(1);
    try {
      if (region !== 0 && saying.handed !== undefined) saying.handed(base + region, names, own ? values.slice(1) : values);
      if (!room(region)) return;
      if (region !== 0) saying.put(`handed ${rendering}${handed.said(names.split(','), own ? values.slice(1) : values).join(', ')}`, lead === 126 ? `${module}\0${region}` : undefined);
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
    get exits(): readonly number[] {
      return exits;
    },
    held: held as ReadonlyMap<ModuleId, string>,
    nameIn: (scope: object): void => handed.nameIn(scope),
    /** Start a case again: refs, and what each module held, outlive it. */
    reset(): void {
      steps = new Map();
      exits = [];
      given = new Map();
      passing = new Set();
    },
  };
}

export = { createHandOver, GAVE_LIMIT };

import storyHanded = require('./story-handed.cjs');
import type probeLog = require('./probe-log.cjs');
import type storyParts = require('./story-parts.cjs');
import type { ModuleId } from './index.js';

type Engine = ReturnType<typeof probeLog.createEngine>;
type Parts = ReturnType<typeof storyParts.createParts>;
