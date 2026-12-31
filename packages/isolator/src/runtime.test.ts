import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { configureResetHandler } from '@variance-authority/ioc/reset/setup';
import { isolated, type Registrar } from './node.js';
import * as runtime from './runtime.js';
import { addSessionSource, nextSession } from './session.js';
import { isolate } from './transform.js';

/** Evaluate a CommonJS module the way a bundler would after the transform: its exports. */
const load = <T>(code: string): T => {
  const module = { exports: {} as T };
  const require = (specifier: string): unknown => {
    if (specifier !== '@variance-authority/isolator/runtime') throw new Error(`unexpected require: ${specifier}`);
    return runtime;
  };
  new Function('require', 'module', 'exports', isolate(code, 'module.cjs').code)(require, module, module.exports);
  return module.exports;
};

const counter = () =>
  load<{ next: () => number; peek: () => number }>(
    'let count = 0;\nmodule.exports = { next: () => ++count, peek: () => count };',
  );

afterEach(() => nextSession());

/**
 * Give the running test ioc's, the isolator's and the Node entry's state of
 * its own, put back when it finishes: under a suite that runs this file through
 * the isolator, they already hold the suite's file and test sessions. A test
 * that starts sessions imports the Node entry again, after `vi.resetModules`.
 * The modules it imported belong to its realm and go with it: a file that runs
 * after it on the same worker would otherwise import a Node entry whose storage
 * no source in the restored realm reads.
 */
const ownRealms = () => {
  const host = globalThis as Record<symbol, unknown>;
  onTestFinished(() => {
    vi.resetModules();
  });
  for (const key of [
    Symbol.for('@variance-authority/ioc/reset'),
    Symbol.for('@variance-authority/isolator'),
    Symbol.for('@variance-authority/isolator/node'),
  ]) {
    const kept = host[key];
    onTestFinished(() => {
      host[key] = kept;
    });
    delete host[key];
  }
};

describe('a variable', () => {
  it('starts every new session from the value the module was loaded with', () => {
    const { next, peek } = counter();
    nextSession();
    next();
    next();
    expect(peek()).toBe(2);
    nextSession();
    expect(peek()).toBe(0);
    expect(next()).toBe(1);
  });

  it('keeps what setup writes before any session starts, in every session to come', () => {
    ownRealms();
    const { next, peek } = counter();
    next();
    nextSession();
    expect(peek()).toBe(1);
  });

  it('reads the value its own session wrote, while another session runs concurrently', async () => {
    const { next, peek } = counter();
    const tick = () => Promise.resolve();
    const run = (times: number) =>
      isolated(async () => {
        for (let n = 0; n < times; n++) {
          next();
          await tick();
        }
        return peek();
      });
    expect(await Promise.all([run(3), run(5)])).toEqual([3, 5]);
    expect(peek()).toBe(0);
  });

  it('reads the innermost isolated session, whichever copy of the Node entry started it', async () => {
    const { next, peek } = counter();
    vi.resetModules();
    const other = await import('./node.js');
    const inner = () => {
      next();
      return peek();
    };
    const outer = (start: <T>(fn: () => T) => T, within: <T>(fn: () => T) => T) =>
      start(() => {
        next();
        return within(inner);
      });
    expect([outer(isolated, other.isolated), outer(other.isolated, isolated)]).toEqual([1, 1]);
  });

  it('starts again for every test once ioc drives resets', async () => {
    // A runner evaluates its setup before the modules a test imports: so here.
    const IOC = Symbol.for('@variance-authority/ioc/reset');
    const realm = (globalThis as Record<symbol, unknown>)[IOC];
    // The worker may keep its realm for the next file: hand it back the registry its setup made.
    onTestFinished(() => {
      (globalThis as Record<symbol, unknown>)[IOC] = realm;
    });
    delete (globalThis as Record<symbol, unknown>)[IOC];
    const hooks: Array<() => void> = [];
    configureResetHandler(
      (run) => hooks.push(run),
      () => {},
    );
    vi.resetModules();
    await import('./session.js');
    const { next, peek } = counter();
    hooks.forEach((run) => run());
    next();
    hooks.forEach((run) => run());
    expect(peek()).toBe(0);
  });

  it("starts every test from what its file wrote outside tests, and drops the test's own writes when it ends", async () => {
    ownRealms();
    const before: Array<() => void> = [];
    const after: Array<() => void> = [];
    configureResetHandler(
      (run) => before.push(run),
      (run) => after.push(run),
    );
    vi.resetModules();
    await import('./session.js');
    const { next, peek } = counter();
    const test = (body: () => number): number => {
      before.forEach((run) => run());
      const read = body();
      after.forEach((run) => run());
      return read;
    };
    // Collection and a `beforeAll` write outside any test: every test after reads it.
    next();
    expect(test(() => (next(), peek()))).toBe(2);
    expect(test(peek)).toBe(1);
    next();
    expect(test(peek)).toBe(2);
    // The next file's setup installs the driver again, before the file is collected.
    configureResetHandler(
      () => {},
      () => {},
    );
    expect(peek()).toBe(0);
  });

  it('starts a concurrent test from what its file wrote outside tests, as it starts every other test', async () => {
    ownRealms();
    configureResetHandler(
      () => {},
      () => {},
    );
    vi.resetModules();
    await import('./session.js');
    const { isolateConcurrentEach } = await import('./node.js');
    const { next, peek } = counter();
    let around: ((runTest: () => number, context: { task: { concurrent?: boolean } }) => number) | undefined;
    isolateConcurrentEach((hook) => (around = hook as typeof around));
    // A `beforeAll` writes outside any test: a concurrent test reads it and keeps its own writes.
    next();
    const concurrent = { task: { concurrent: true } };
    expect([around!(() => (next(), peek()), concurrent), around!(peek, concurrent)]).toEqual([2, 1]);
  });

  it("starts a Jest concurrent test from what its file wrote outside tests", async () => {
    ownRealms();
    configureResetHandler(
      () => {},
      () => {},
    );
    vi.resetModules();
    await import('./session.js');
    const { isolateConcurrentTests } = await import('./node.js');
    const { next, peek } = counter();
    const bodies: Array<() => number> = [];
    const test = { concurrent: ((_name: unknown, fn?: unknown) => bodies.push(fn as () => number)) as Registrar };
    isolateConcurrentTests(test);
    test.concurrent('writes', () => (next(), peek()));
    test.concurrent('reads', peek);
    next();
    expect(bodies.map((body) => body())).toEqual([2, 1]);
  });

  it('answers with the first source that has a session', () => {
    const { next, peek } = counter();
    const session = {};
    const remove = addSessionSource(() => session);
    next();
    remove();
    expect(peek()).toBe(0);
    const again = addSessionSource(() => session);
    expect(peek()).toBe(1);
    again();
  });

  it('starts every other session from what the module held when it loaded, not what the session it loaded in wrote since', () => {
    const { next, peek } = counter();
    next();
    next();
    nextSession();
    expect(peek()).toBe(0);
  });

  it('keeps what the module did to it while it loaded', () => {
    const { mode } = load<{ mode: () => string }>('let mode = "dev";\nmode = "prod";\nmodule.exports = { mode: () => mode };');
    nextSession();
    expect(mode()).toBe('prod');
  });
});

describe("a module's frame", () => {
  it('keeps one object for two names when one of them every session shares', () => {
    const { same } = load<{ same: () => boolean }>(
      'const state = { items: [] };\nconst keep = [];\nkeep.push(state.items);\nmodule.exports = { same: () => keep[0] === state.items };',
    );
    nextSession();
    expect(same()).toBe(true);
  });

  it('runs every declaration once, as the module reaches it', () => {
    const calls: string[] = [];
    (globalThis as Record<string, unknown>).record = (at: string) => calls.push(at);
    const { read } = load<{ read: () => number }>('let x = (record("x"), 1);\nlet y = (record("y"), 2);\nmodule.exports = { read: () => x + y };');
    nextSession();
    expect(read()).toBe(3);
    expect(calls).toEqual(['x', 'y']);
    delete (globalThis as Record<string, unknown>).record;
  });

  it('keeps an alias an alias of the object its session holds', () => {
    const { bump, peek } = load<{ bump: () => number; peek: () => number }>(
      'let x = { n: 0 };\nconst y = { x };\nmodule.exports = { bump: () => ++y.x.n, peek: () => x.n };',
    );
    nextSession();
    bump();
    nextSession();
    expect(bump()).toBe(1);
    expect(peek()).toBe(1);
  });

  it('keeps a let in its dead zone and a var hoisted until the declaration runs', () => {
    expect(() => load('const early = () => x;\nearly();\nlet x = 1;')).toThrow(ReferenceError);
    expect(load<{ seen: unknown }>('const early = () => x;\nconst seen = early();\nvar x = 1;\nmodule.exports = { seen };').seen).toBeUndefined();
  });

  it('refuses a write to a let inside its own initializer, as the module would', () => {
    expect(() => load('let count = (count = 1);')).toThrow(ReferenceError);
    expect(() => load('let { a = (a = 1) } = {};')).toThrow(ReferenceError);
  });

  it('refuses to assign a const, as the module would', () => {
    const { set } = load<{ set: () => void }>('const list = [];\nmodule.exports = { set: () => { list = []; } };');
    expect(set).toThrow(TypeError);
  });

  it('gives a destructuring declaration one value per session', () => {
    const { next } = load<{ next: () => number }>('let { n } = { n: 0 };\nmodule.exports = { next: () => ++n };');
    nextSession();
    next();
    nextSession();
    expect(next()).toBe(1);
  });
});

describe('an object a module holds', () => {
  const store = () =>
    load<{
      handlers: () => unknown[];
      registry: () => Map<string, { n: number }>;
      tags: () => Set<object>;
      config: () => { mode: string; nested: { on: boolean } };
      tag: object;
    }>(
      [
        'const handlers = [];',
        'handlers.push("loaded");',
        'const registry = new Map();',
        'registry.set("a", { n: 0 });',
        'const tag = {};',
        'const tags = new Set([tag]);',
        'const config = { mode: "a", nested: { on: false } };',
        'module.exports = { handlers: () => handlers, registry: () => registry, tags: () => tags, config: () => config, tag };',
      ].join('\n'),
    );

  it('holds what the module put in it while it loaded, in every session', () => {
    const { handlers, registry } = store();
    nextSession();
    expect(handlers()).toEqual(['loaded']);
    expect(registry().get('a')).toEqual({ n: 0 });
  });

  it('holds what another module put in it as that module loaded, in every session after', () => {
    const { register, registered } = load<{ register: (name: string) => void; registered: () => number }>(
      'const entries = new Map();\nmodule.exports = { register: (name) => entries.set(name, true), registered: () => entries.size };',
    );
    const host = globalThis as { register?: (name: string) => void };
    host.register = register;
    onTestFinished(() => {
      delete host.register;
    });
    nextSession();
    // A module that registers itself as it loads, as a plugin or a route does, and holds no variable of its own.
    load('globalThis.register("plugin");');
    expect(registered()).toBe(1);
    nextSession();
    expect(registered()).toBe(1);
  });

  it('holds what another module put in it as that module loaded beside what a session that read it first wrote, and in every session after', () => {
    const { register, registered } = load<{ register: (name: string) => void; registered: () => number }>(
      'const entries = new Map();\nmodule.exports = { register: (name) => entries.set(name, true), registered: () => entries.size };',
    );
    const host = globalThis as { register?: (name: string) => void };
    host.register = register;
    onTestFinished(() => {
      delete host.register;
    });
    nextSession();
    register('own');
    load('globalThis.register("plugin");');
    expect(registered()).toBe(2);
    nextSession();
    expect(registered()).toBe(1);
  });

  it('holds what another module put in it as that module loaded in a session that read it before, while another session was in force', () => {
    const { register, registered } = load<{ register: (name: string) => void; registered: () => number }>(
      'const entries = new Map();\nmodule.exports = { register: (name) => entries.set(name, true), registered: () => entries.size };',
    );
    const host = globalThis as { register?: (name: string) => void };
    host.register = register;
    onTestFinished(() => {
      delete host.register;
    });
    nextSession();
    expect(registered()).toBe(0);
    isolated(() => load('globalThis.register("plugin");'));
    expect(registered()).toBe(1);
  });

  it('holds what another module put in a list, an object and a Set as that module loaded, in a session that read them first', () => {
    const { add, read } = load<{ add: () => void; read: () => unknown }>(
      [
        'const list = [];',
        'const byName = { nested: { names: [] } };',
        'const seen = new Set();',
        'const byKey = new Map([["k", []]]);',
        'module.exports = {',
        '  add: () => { list.push("p"); byName.nested.names.push("p"); byName.p = 1; seen.add("p"); byKey.get("k").push("p"); },',
        '  read: () => [list, byName, [...seen], byKey.get("k")],',
        '};',
      ].join('\n'),
    );
    const host = globalThis as { add?: () => void };
    host.add = add;
    onTestFinished(() => {
      delete host.add;
    });
    nextSession();
    read();
    load('globalThis.add();');
    const after = [['p'], { nested: { names: ['p'] }, p: 1 }, ['p'], ['p']];
    expect(read()).toEqual(after);
    nextSession();
    expect(read()).toEqual(after);
  });

  // `Map.prototype.getOrInsert` is in Node 26 and later.
  it.runIf('getOrInsert' in Map.prototype)('holds what another module put in a Map through `getOrInsert` as it loaded, and in the value that call answered', () => {
    const { route, routes } = load<{ route: (name: string) => string[]; routes: () => unknown }>(
      'const byName = new Map();\nmodule.exports = { route: (name) => byName.getOrInsert(name, []), routes: () => [...byName] };',
    );
    const host = globalThis as { route?: (name: string) => string[] };
    host.route = route;
    onTestFinished(() => {
      delete host.route;
    });
    nextSession();
    expect(routes()).toEqual([]);
    load('globalThis.route("home").push("p");');
    expect(routes()).toEqual([['home', ['p']]]);
    nextSession();
    expect(routes()).toEqual([['home', ['p']]]);
  });

  it.runIf('getOrInsertComputed' in Map.prototype)('computes a value put in a Map as a module loads once, and gives every session its own copy', () => {
    const { byName, shared } = load<{ byName: () => Map<string, string[]>; shared: () => string[] }>(
      'const byName = new Map(); const shared = []; module.exports = { byName: () => byName, shared: () => shared };',
    );
    const compute = vi.fn(() => shared());
    const host = globalThis as { byName?: () => Map<string, string[]>; compute?: () => string[] };
    Object.assign(host, { byName, compute });
    onTestFinished(() => {
      delete host.byName;
      delete host.compute;
    });
    nextSession();
    byName();
    load('globalThis.byName().getOrInsertComputed("home", globalThis.compute).push("p");');
    expect(compute).toHaveBeenCalledTimes(1);
    byName().get('home')!.push('mine');
    nextSession();
    expect([...byName()]).toEqual([['home', ['p']]]);
  });

  // As a page would: `getOrInsertComputed` computes nothing for a key its map holds, so there is nothing to give.
  it.runIf('getOrInsertComputed' in Map.prototype).each([
    ['getOrInsert', '[]', [['home', []]]],
    ['getOrInsertComputed', '() => { throw new Error("computed for a key the map holds"); }', []],
  ])('keeps what the current test holds from the other sessions when a loading module calls `%s`', (method, given, others) => {
    const { byName } = load<{ byName: () => Map<string, string[]> }>('const byName = new Map(); module.exports = { byName: () => byName };');
    const host = globalThis as { byName?: () => Map<string, string[]> };
    host.byName = byName;
    onTestFinished(() => {
      delete host.byName;
    });
    nextSession();
    byName().set('home', ['of this test']);
    load(`globalThis.byName().${method}("home", ${given});`);
    expect([...byName()]).toEqual([['home', ['of this test']]]);
    nextSession();
    expect([...byName()]).toEqual(others);
  });

  it('is a copy of its own in every session, as deep as arrays, plain objects and Map values go', () => {
    const { handlers, registry, config } = store();
    nextSession();
    handlers().push('test');
    registry().get('a')!.n = 1;
    registry().set('b', { n: 2 });
    config().nested.on = true;
    nextSession();
    expect(handlers()).toEqual(['loaded']);
    expect([...registry().entries()]).toEqual([['a', { n: 0 }]]);
    expect(config()).toEqual({ mode: 'a', nested: { on: false } });
  });

  it('shares what a Set holds and a frozen object', () => {
    const { tags, tag } = store();
    nextSession();
    expect([...tags()][0]).toBe(tag);
    const { frozen } = load<{ frozen: () => object }>('const list = [Object.freeze({ a: 1 })];\nmodule.exports = { frozen: () => list[0] };');
    const first = frozen();
    nextSession();
    expect(frozen()).toBe(first);
  });

  it('shares an instance of a class', () => {
    (globalThis as Record<string, unknown>).Box = class Box {
      n = 0;
    };
    const { box } = load<{ box: () => { n: number } }>('let box = { inner: new globalThis.Box() };\nmodule.exports = { box: () => box.inner };');
    nextSession();
    box().n = 1;
    nextSession();
    expect(box().n).toBe(1);
    delete (globalThis as Record<string, unknown>).Box;
  });

  it('keeps the symbols and holes of an array', () => {
    const { items } = load<{ items: () => unknown[] & Record<PropertyKey, unknown> }>(
      [
        'const items = [];',
        'items[Symbol.for("metadata")] = 42;',
        'items.length = 2;',
        'module.exports = { items: () => items };',
      ].join('\n'),
    );
    nextSession();
    expect(items()[Symbol.for('metadata')]).toBe(42);
    expect([items().length, 0 in items()]).toEqual([2, false]);
  });

  it('can be frozen', () => {
    const { freeze } = load<{ freeze: () => unknown }>('const config = { mode: "a" };\nmodule.exports = { freeze: () => Object.freeze(config) };');
    expect(Object.isFrozen(freeze())).toBe(true);
  });
});
