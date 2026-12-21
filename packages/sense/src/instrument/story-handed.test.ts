import { createRequire } from 'node:module';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { instrument } from './index.js';
import probeLists from './probe-lists.cjs';
import probeLog from './probe-log.cjs';
import probeSet from './probe-set.cjs';
import { instrumentTransformed } from './transformed.js';

/**
 * The tap as a seam loads it: built, because it `require`s the engine and the
 * spelling by the names the build gives them.
 */
const storyTap = createRequire(import.meta.url)(
  '../../dist/instrument/story-tap.cjs',
) as typeof import('./story-tap.cjs');
const { listen } = createRequire(import.meta.url)('../../dist/instrument/story-listen.cjs') as typeof import('./story-listen.cjs');

type Engine = ReturnType<typeof probeLog.createEngine>;

/** What each bucket's read-out holds, with the evaluating bit beside each ordinal. */
function presence(engine: Engine, bucket: ReturnType<Engine['open']>): unknown {
  return probeLists.lists(engine.read(bucket), true);
}

const HANDED = `
const cart = { items: new Array(1000).fill(0) };
const label = 'x'.repeat(100);
class Till {}
function total(c, { tax }, ...rest) { return c.items.length + tax + rest.length }
function* lines(c) { yield c }
function checkout(n) { out.push(total(cart, { tax: n }, label, new Till())); out.push([...lines(cart)].length) }
`;

/** {@link HANDED} evaluated once against a fresh engine's root, or a tap in front of it. */
function handed(tapped: boolean) {
  const engine = probeLog.createEngine(false, probeSet.probeSet);
  engine.use(engine.open('case'));
  const tap = tapped ? storyTap.createTap(engine, storyTap.TAPE_LIMIT) : undefined;
  const context = createContext({ out: [], __VA__: tap?.root ?? engine.root });
  runInContext(instrument(HANDED, 'fixture.js')!.code, context, { filename: 'fixture.js' });
  return { tap, run: (code: string): unknown => runInContext(code, context) };
}

describe('what a function was handed, and what a module holds', () => {
  it('keeps the note of a name that begins with a dollar, which is no end of a call', () => {
    const { tap, run } = handed(true);

    run('const $held = 1');
    run(instrument('const $ = 1; [2].forEach(function ($el) {});', 'dollar.js')!.code);

    const notes = tap!.read().notes.map(([, , text]) => text);
    expect(notes).toContain('holds $=1');
    expect(notes).toContain('handed $el=2');
  });

  it('names an object by a ref, the same one wherever it goes, and never its contents', () => {
    const { tap, run } = handed(true);

    run('checkout(2)');

    expect(tap!.read().notes.map(([, , text]) => text)).toEqual([
      `holds cart=ref1 Object, label='${'x'.repeat(39)}…', Till=ref2 class Till, total=ref3 function total, lines=ref4 function lines, checkout=ref5 function checkout`,
      'handed n=2',
      'handed c=ref1 Object, tax=2, rest=ref6 Array(2), c.items=ref7 Array(1000)',
      'gave total=1004',
    ]);
    // A generator's body is left as it was: what it was handed is not asked for.
    expect(run('out')).toEqual([1004, 1]);
  });

  it('names an object by the same ref in a later case, since the realm still holds it', () => {
    const { tap, run } = handed(true);

    run('checkout(2)');
    tap!.reset();
    run('checkout(3)');

    expect(tap!.read().notes.map(([, , text]) => text)).toContain('handed c=ref1 Object, tax=3, rest=ref8 Array(2), c.items=ref7 Array(1000)');
  });

  it('keeps what each module holds past a reset, since a module runs once and its cases come after', () => {
    const { tap, run } = handed(true);

    tap!.reset();
    run('checkout(2)');

    const { held, notes } = tap!.read();
    expect(notes.map(([, , text]) => text)).not.toContainEqual(expect.stringMatching(/^holds /));
    expect([...held]).toEqual([['fixture.js', expect.stringMatching(/^holds cart=ref1 Object, label=/)]]);
  });

  it('names an object by what its framework calls it, when the framework said so to the realm', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const branded = (value: object): string | undefined => {
      const brand = Object.getOwnPropertyDescriptor(value, 'brand')?.value;
      return typeof brand === 'string' ? brand : undefined;
    };
    const failing = (): string => {
      throw new Error('a framework that cannot tell');
    };
    const scope = { __VA__: tap.root, [Symbol.for('variance-authority.story.kind')]: [failing, branded] };
    listen(tap, scope);
    const source = "const Theme = { brand: 'ui.theme' };\nconst Plain = { other: 1 };\n";
    runInContext(instrument(source, 'fixture.js')!.code, createContext(scope), { filename: 'fixture.js' });

    // A namer that throws is passed over, and an object no namer knows is named as before.
    expect(tap.read().notes.map(([, , text]) => text)).toEqual(['holds Theme=ref1 ui.theme, Plain=ref2 Object']);
  });

  it('opens a component\'s own note with its instance and render, when the framework says whose call it is', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    let rendering: { instance: number; render: number; component: unknown } | undefined;
    const scope = { __VA__: tap.root, [Symbol.for('variance-authority.story.instance')]: () => rendering };
    listen(tap, scope);
    const context = createContext(scope);
    // Each in a function of its own, as a module is: the instrumented code declares its probes with `var`.
    const load = (source: string, file: string, name: string): void =>
      void runInContext(`globalThis.${name} = (() => {${instrument(source, file)!.code}; return ${name} })()`, context, { filename: file });
    // A helper of the same parameters, in this module and at the same place in another, is called while the component renders.
    load('function other(a) { return a }', 'other.js', 'other');
    load('function List({ a }) { if (a) return help(a) + other(a); return [a].map((a) => a) }\nfunction help(a) { return a }', 'list.js', 'List');
    const run = (code: string, instance = 0, render = 0): void => {
      rendering = instance === 0 ? undefined : { instance, render, component: runInContext('List', context) };
      runInContext(code, context);
    };
    run('List({ a: 1 })', 1, 1);
    run('List({ a: 0 })', 2, 1);
    run('List({ a: 0 })', 1, 2);
    run('List({ a: 2 })');

    expect(tap.read().notes.map(([, , text]) => text).filter((text) => text.startsWith('handed '))).toEqual([
      'handed #1.1 a=1', 'handed a=1', 'handed a=1',
      'handed #2.1 a=0', 'handed a=0',
      'handed #1.2 a=0', 'handed a=0',
      'handed a=2', 'handed a=2', 'handed a=2',
    ]);
  });

  it('marks the call of a component whose default calls a function, and not that function\'s', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const scope: Record<string | symbol, unknown> = { __VA__: tap.root };
    listen(tap, scope);
    const context = createContext(scope);
    for (const [name, source] of [['pick', 'function pick(a) { return a }'], ['List', 'function List(a = pick(1)) { return a }']] as const) {
      runInContext(`globalThis.${name} = (() => {${instrument(source, `${name}.js`)!.code}; return ${name} })()`, context, { filename: `${name}.js` });
    }
    const component = runInContext('List', context) as object;
    scope[Symbol.for('variance-authority.story.instance')] = () => ({ instance: 1, render: 1, component });

    runInContext('List()', context);

    expect(tap.read().notes.map(([, , text]) => text).filter((text) => text.startsWith('handed '))).toEqual(['handed #1.1 a=1', 'handed a=1']);
  });

  it.each([
    // A probe moved in front of the parameters marks the step there, in a call of its own.
    ['whose default is a function', 'function List(a = (a) => a) { const got = Object(a); return got ? [a].map((a) => a) : 0 }', 0],
    ['in a text a transform put functions in front of', 'function List(a) { return [a].map((a) => a) }', 2],
  ])('opens the note of a component %s, and no callback\'s', (_, source, helpers) => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const scope: Record<string | symbol, unknown> = { __VA__: tap.root };
    listen(tap, scope);
    const context = createContext(scope);
    const written = Array.from({ length: helpers }, (_unused, at) => `function helper${at}(a) { return a }\n`).join('');
    const mappings = `${';'.repeat(helpers)}AAAA${',CAAC'.repeat(source.length - 1)}`;
    runInContext(instrumentTransformed(source, written + source, { file: 'list.js', mappings, source: 0 })!.code, context, { filename: 'list.js' });
    const component = runInContext('List', context) as object;
    let render = 0;
    scope[Symbol.for('variance-authority.story.instance')] = () => ({ instance: 1, render, component });

    for (render = 1; render <= 2; render += 1) runInContext(`List(${render})`, context);

    const marked = tap.read().notes.map(([, , text]) => text).filter((text) => text.startsWith('handed #'));
    expect(marked.map((text) => /^handed #\S+ a=\d/.exec(text)?.[0])).toEqual(['handed #1.1 a=1', 'handed #1.2 a=2']);
  });

  it('asks for the instance of a render its tape has no room for, so the framework counts it and the next one kept shows the gap', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const scope: Record<string | symbol, unknown> = { __VA__: tap.root };
    listen(tap, scope);
    const context = createContext(scope);
    runInContext(instrument('function List(a) { return a }', 'list.js')!.code, context, { filename: 'list.js' });
    const component = runInContext('List', context) as object;
    let renders = 0;
    scope[Symbol.for('variance-authority.story.instance')] = () => ({ instance: 1, render: (renders += 1), component });

    for (let call = 0; call < storyTap.NOTE_LIMIT + 5; call += 1) runInContext('List(1)', context);
    tap.read();
    tap.reset();
    runInContext('List(1)', context);

    expect(tap.read().notes.map(([, , text]) => text)).toEqual([`handed #1.${storyTap.NOTE_LIMIT + 6} a=1`, 'gave List=1']);
  });

  it('keeps its own questions out of the story where the framework that answers them is instrumented too, as a linked package is', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const scope: Record<string | symbol, unknown> = { __VA__: tap.root };
    listen(tap, scope);
    const context = createContext(scope);
    for (const [file, text] of [['list.js', 'function List(a) { return a }'], ['framework.js', 'let asked = 0; function kind(value) { return "thing" } function now(hook) { asked += 1; return { instance: 1, render: 1, component: List } }']] as const) {
      runInContext(instrument(text, file)!.code, context, { filename: file });
    }
    scope[Symbol.for('variance-authority.story.kind')] = [runInContext('kind', context)];
    scope[Symbol.for('variance-authority.story.instance')] = runInContext('now', context);
    const before = tap.read().visits;

    runInContext('List({})', context);

    const { notes, visits } = tap.read();
    expect(notes.map(([, , text]) => text).filter((text) => text.startsWith('handed'))).toEqual([expect.stringMatching(/^handed #1\.1 a=ref\d+ thing$/)]);
    expect([visits - before, notes.at(-1)![0]]).toEqual([1, visits]);
    expect(runInContext('asked', context)).toBe(1);
  });

  it('never crowds out what the code said, however often a function is handed something', () => {
    const { tap, run } = handed(true);

    for (let call = 0; call <= storyTap.NOTE_LIMIT; call += 1) run('total(cart, { tax: 0 })');
    tap!.note('console.log done');

    const notes = tap!.read().notes.map(([, , text]) => text);
    expect(notes.at(-1)).toBe('console.log done');
    expect(notes.filter((text) => text.startsWith('handed '))).toHaveLength(storyTap.NOTE_LIMIT - 1);
  });

  it('spells a string on one line', () => {
    const { tap, run } = handed(true);

    run(`total(cart, { tax: 'a\\nb' })`);

    expect(tap!.read().notes.slice(-2).map(([, , text]) => text)).toEqual([
      "handed c=ref1 Object, tax='a\\nb', rest=ref6 Array(0), c.items=ref7 Array(1000)",
      "gave total='1000a\\nb0'",
    ]);
  });

  it('names a proxy without running its traps, so no trap is taped, says what it was handed, or is present', () => {
    const source = `let trapped = 0;
const draft = new Proxy({}, { getPrototypeOf(target) { trapped += 1; return Object.getPrototypeOf(target) } });
function keep(d) { return d }`;
    const [plain, engine] = [probeLog.createEngine(false, probeSet.probeSet), probeLog.createEngine(false, probeSet.probeSet)];
    const [plainCase, bucket] = [plain.open('case'), engine.open('case')];
    plain.use(plainCase);
    engine.use(bucket);
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const contexts = [createContext({ __VA__: plain.root }), createContext({ __VA__: tap.root })];
    for (const context of contexts) runInContext(instrument(source, 'fixture.js')!.code, context, { filename: 'fixture.js' });
    const [, context] = contexts;
    const before = tap.read().taped;

    for (const each of contexts) runInContext('keep(draft)', each);

    // The trap is the handler's code: had it run, the story would record a presence the run without it does not.
    expect(presence(engine, bucket)).toEqual(presence(plain, plainCase));
    expect(tap.read().notes.map(([, , text]) => text)).toEqual([
      expect.stringMatching(/^holds trapped=0, draft=ref1 proxy, keep=ref\d+ function keep$/),
      'handed d=ref1 proxy',
    ]);
    expect(tap.read().taped - before).toBe(1);
    expect(runInContext('trapped', context)).toBe(0);
  });

  it('says the property a guard tests below a parameter, and leaves out one only a getter or a proxy holds', () => {
    const source = `let got = 0, trapped = 0;
const plain = { size: 2, tags: ['a'] };
const lazy = { get size() { got += 1; return 2 }, tags: [] };
const draft = new Proxy({ size: 1 }, { getOwnPropertyDescriptor(target, key) { trapped += 1; return Reflect.getOwnPropertyDescriptor(target, key) } });
function weigh(o) { if (o.size === 0 || !o.tags || o.constructor === undefined) return 0; return 1 }`;
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const context = createContext({ __VA__: tap.root });
    runInContext(instrument(source, 'fixture.js')!.code, context, { filename: 'fixture.js' });

    for (const call of ['weigh(plain)', 'weigh(lazy)', 'weigh(draft)', 'weigh(null)']) {
      try {
        runInContext(call, context);
      } catch {
        // `weigh(null)` throws in the code itself, after the tap has said what it was handed.
      }
    }

    // What a getter or a trap holds is the object's code: read, it would run in the story and nowhere else.
    expect(tap.read().notes.map(([, , text]) => text).filter((text) => text.startsWith('handed '))).toEqual([
      'handed o=ref1 Object, o.size=2, o.tags=ref5 Array(1), o.constructor=ref6 function Object',
      'handed o=ref2 Object, o.tags=ref7 Array(0), o.constructor=ref6 function Object',
      'handed o=ref3 proxy',
      'handed o=null',
    ]);
    expect(runInContext('[got, trapped]', context)).toEqual([1, 0]);
  });

  it('says what a value no parameter holds was where a guard reads it, on its function\'s entry, and nothing of one no guard reads', async () => {
    const source = `const split = (s) => s.split(' ').filter(Boolean);
async function box(value) { const parts = split(value), kept = split(value); const got = await Promise.resolve(value); if (parts.length === 0 || !got) return null; return kept }`;
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const context = createContext({ __VA__: tap.root });
    const instrumented = instrument(source, 'fixture.js')!;
    runInContext(instrumented.code, context, { filename: 'fixture.js' });

    await runInContext("box('a b')", context);

    // A note stands on the step its function's entry marked, whatever the tape took since: `split` and the resume were taped after it.
    const { tape, notes, rows } = tap.read();
    for (const site of ['parts@2:124', 'got@2:147']) {
      const [taped] = notes.find(([, , text]) => text.startsWith(`returned ${site}=`))!;
      const before = instrumented.blocks.find((block) => block.ordinal === (tape[taped - 1]! & 0x7fffffff) - rows.bases[0]!);
      expect(before).toMatchObject({ name: 'box', path: 'entry' });
    }

    expect(notes.map(([, , text]) => text).filter((text) => !text.startsWith('holds '))).toEqual([
      "handed value='a b'",
      // Said where the guard reads it, by its name and the line and column it starts at, on the step box's entry marked;
      // the module's bindings took the refs before it. A chain's next link (`.filter` of what `split` returned) is no guard.
      'returned parts@2:124=ref3 Array(2)',
      "returned got@2:147='a b'",
      "handed s='a b'",
      "handed s='a b'",
    ]);
  });

  it('says each value a guard read once a case, keeps a call\'s receiver, and changes nothing the guard reads', () => {
    const source = `const o = { v: 7, get() { return this.v } };
function walk(xs) { let at = null; for (const x of xs) { at = x; if (at) {} } return at }
function read() { return o.get() ?? 0 }`;
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const context = createContext({ __VA__: tap.root });
    runInContext(instrument(source, 'fixture.js')!.code, context, { filename: 'fixture.js' });

    expect(runInContext('[walk([1, 2, 3, 0]), walk([1, 5]), read()]', context)).toEqual([0, 5, 7]);
    expect(tap.read().notes.map(([, , text]) => text).filter((text) => text.startsWith('returned '))).toEqual([
      'returned at@2:70=1',
      'returned at@2:70=2',
      'returned at@2:70=3',
      'returned at@2:70=0',
      // A second entry reads `1` again: the case has said it, so it is not said twice.
      'returned at@2:70=5',
      'returned get@3:26=7',
    ]);
  });

  it('spends no room on a value a guard read that the case has said, so a later value is said', () => {
    const source = `function walk(xs) { let at = null; for (const x of xs) { at = x; if (at) {} } return at }
function take(v) { return v }`;
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const context = createContext({ __VA__: tap.root, limit: storyTap.NOTE_LIMIT });
    runInContext(instrument(source, 'fixture.js')!.code, context, { filename: 'fixture.js' });
    // One value reaches the guard more times than the case has room for notes, then a second one does.
    runInContext('walk([...Array(limit + 1).fill(1), 2]); take(3)', context);
    const notes = tap.read().notes.map(([, , text]) => text);
    expect(notes.filter((text) => text.startsWith('returned '))).toEqual(['returned at@1:70=1', 'returned at@1:70=2']);
    expect(notes).toContain('handed v=3');
  });

  it('spells no value a guard read once the tape has no room for it', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    let asked = 0;
    const scope = { __VA__: tap.root, [Symbol.for('variance-authority.story.kind')]: [() => void (asked += 1)] };
    listen(tap, scope);
    const context = createContext(scope);
    runInContext(instrument('function fill(n) { return n }\nfunction step() { const o = {}; if (o) return o }', 'fixture.js')!.code, context, { filename: 'fixture.js' });

    for (let call = 0; call <= storyTap.NOTE_LIMIT; call += 1) runInContext('fill(1)', context);
    asked = 0;
    for (let call = 0; call < 8; call += 1) runInContext('step()', context);

    // Past the room the value is not spelled at all, so no framework is asked what it is.
    expect(asked).toBe(0);
  });

  it('reads a path below a string as the code does, and runs no trap and no inherited field to name the value at a path', () => {
    const source = `let trapped = 0;
const handler = { getOwnPropertyDescriptor(t, k) { trapped += 1; return Reflect.getOwnPropertyDescriptor(t, k) }, getPrototypeOf(t) { trapped += 1; return Reflect.getPrototypeOf(t) } };
const kid = { kid: new Proxy({}, handler) };
const odd = { kid: Object.create(new Proxy({}, handler)) };
const lazy = { get kid() { return 1 } };
function look(o) { return !o.kid }
function second(key) { return key[1] === 'a' }`;
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    // A framework's namer reads the value it is asked about, so a proxy must never reach it.
    const branded = (value: object): string | undefined => {
      const brand = Object.getOwnPropertyDescriptor(value, 'brand')?.value;
      return typeof brand === 'string' ? brand : undefined;
    };
    const scope = { __VA__: tap.root, [Symbol.for('variance-authority.story.kind')]: [branded] };
    listen(tap, scope);
    const context = createContext(scope);
    runInContext(instrument(source, 'fixture.js')!.code, context, { filename: 'fixture.js' });

    for (const call of ['look(kid)', 'look(odd)', "second('xa')", "second(['x', 'a'])", "Object.prototype.value = 'inherited'; look(lazy)"]) {
      runInContext(call, context);
    }

    expect(tap.read().notes.map(([, , text]) => text).filter((text) => text.startsWith('handed '))).toEqual([
      expect.stringMatching(/^handed o=ref\d+ Object, o\.kid=ref\d+ proxy$/),
      expect.stringMatching(/^handed o=ref\d+ Object, o\.kid=ref\d+ Object$/),
      "handed key='xa', key[1]='a'",
      expect.stringMatching(/^handed key=ref\d+ Array\(2\), key\[1\]='a'$/),
      expect.stringMatching(/^handed o=ref\d+ Object$/),
    ]);
    expect(runInContext('trapped', context)).toBe(0);
  });

  it('asks nothing of a module when no story listens', () => {
    const { run } = handed(false);

    run('checkout(2)');

    expect(run('out')).toEqual([1004, 1]);
    expect(run('__vaL')).toBeUndefined();
  });
});

describe('what a named function gave back', () => {
  const GAVE = `
class Router { add(path) { if (path === '*') throw new RangeError('no ' + path); if (path === '!') throw path; return path.length } }
function pick(n) { if (n > 2) return { n }; return n % 2 === 0 ? 'even' : null }
function many(n) { return n }
function echo(v, threw) { if (threw) throw v; return v }
const once = (function () { return 1 })();
function run() {
  const r = new Router(), out = [r.add('ab'), r.add('ab')];
  for (const path of ['*', '!']) try { r.add(path) } catch (error) { out.push(String(error)) }
  out.push(pick(1), pick(2), pick(3).n);
  for (let i = 0; i < 12; i += 1) out.push(many(i));
  echo(1);
  try { echo(1, true) } catch {}
  return out.length;
}
`;

  it('says each primitive it returned once a case and what its throw threw, counts the values past the cap, and changes nothing it returns', () => {
    const engine = probeLog.createEngine(false, probeSet.probeSet);
    engine.use(engine.open('case'));
    const tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    const context = createContext({ __VA__: tap.root });
    runInContext(instrument(GAVE, 'fixture.js')!.code, context, { filename: 'fixture.js' });
    tap.reset();

    expect(runInContext('run()', context)).toBe(19);

    const { notes, unnoted } = tap.read();
    expect(notes.map(([, , text]) => text).filter((text) => /^(gave|threw) /.test(text))).toEqual([
      'gave Router/add=2',
      "threw Router/add=RangeError 'no *'",
      "threw Router/add='!'",
      'gave pick=null',
      "gave pick='even'",
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => `gave many=${n}`),
      // A value thrown is not one returned, though both spell `1`.
      'gave echo=1',
      'threw echo=1',
      'gave run=19',
    ]);
    // An object returned is not said, nor anything a function with no name gave.
    expect(unnoted).toBe(4);
  });

  it('throws what the function threw where no proxy can be told, as in a page, and runs no trap to say it', () => {
    // A page's realm has no `process`, so the tap cannot ask Node which objects are proxies.
    const ask = process.getBuiltinModule;
    Object.assign(process, { getBuiltinModule: undefined });
    let tap: ReturnType<typeof storyTap.createTap>;
    try {
      const engine = probeLog.createEngine(false, probeSet.probeSet);
      engine.use(engine.open('case'));
      tap = storyTap.createTap(engine, storyTap.TAPE_LIMIT);
    } finally {
      Object.assign(process, { getBuiltinModule: ask });
    }
    const context = createContext({ __VA__: tap.root });
    // Only `fail` is instrumented: what a module holds and what a function was handed are other notes, read as before.
    runInContext(instrument('let next;\nfunction fail() { throw next }', 'fixture.js')!.code, context, { filename: 'fixture.js' });
    runInContext(
      `const revoked = Proxy.revocable({}, {});
revoked.revoke();
const trapsRun = [];
const counted = (name) => (...args) => { trapsRun.push(name); return Reflect[name](...args) };
var live = new Proxy(new Error('x'), Object.fromEntries(Object.getOwnPropertyNames(Reflect).map((name) => [name, counted(name)])));`,
      context,
    );

    expect(runInContext('next = revoked.proxy; try { fail() } catch (thrown) { thrown === next }', context)).toBe(true);
    expect(runInContext('next = live; try { fail() } catch (thrown) { thrown === next }', context)).toBe(true);
    expect(runInContext('trapsRun', context)).toEqual([]);
  });
});

