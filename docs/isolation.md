# The isolator: module state, one value per test

A module-level variable outlives the test that changed it, so a suite passes in
the order it was written and fails in another. The isolator,
`@variance-authority/isolator`, rewrites each module at build time so that its
mutable state has one value per test. A module still loads once; each test reads
its own copy, starting from what the module held when it finished loading and
what its test file wrote outside tests. You add it as a plugin, a transformer or
a loader to the tool you have. It is experimental: what the rewrite costs a hot
path is not measured.

## A counter that remembers the test before

```js
// src/counter.js
let count = 0;

export const next = () => {
  count += 1;
  return count;
};
```

Two tests in one file each expect a fresh counter to count `1`. The second
reads what the first left, and fails: it expected `1` and got `2`.

The isolator rewrites `counter.js` as the runner loads it. The file on disk
and the test file are unchanged:

```js
import * as __isolator from "@variance-authority/isolator/runtime"; const __frame = __isolator.frame({"count":"let"}); __frame.step(() => { __frame.init.count = 0 });

export const next = () => {
  __frame.$.count += 1;
  return __frame.$.count;
};; __frame.loaded();
```

With it, the second test reads `1`, and both pass.

`count` now lives in the module's frame, which keeps one set of values per
session — here, one per test — and copies the module's values into a session the
first time that session reaches them. What tells the isolator that a test began
or ended is
[`@variance-authority/ioc`](https://variance-authority.dev/reference/packages/ioc):
its driver, installed by one setup call into the runner's `beforeEach` and
`afterEach`, says when a file starts, when a test starts and when it ends. The
isolator's runtime registers with it once, and starts each test in a session of
its own, opened from its file's.

The rewrite comes in by tool: a transformer for Jest, a plugin for Vitest and
Storybook, a loader for Rspack and webpack. Test runners pair it with ioc's
setup call; Storybook and a browser page start a session themselves, with
`nextSession()`. The [package README](../packages/isolator/README.md) sets each
one up.

## Why not load the modules again

A fresh module registry per test file, which Jest and Vitest both give by
default, loads every module again for each file, and every file pays for the
load; two tests in one file still share what it loaded, as the counter shows.
Resetting the registry between tests, with `jest.resetModules()` or
`vi.resetModules()`, gives a test a fresh module only when the test imports it
again, and splits a singleton two modules shared into two objects. A reset
handler per variable, written with ioc, is exact and cheap, and nobody writes
hundreds of them.

The isolator writes the equivalent at build time: each rewritten variable is
read through its module's frame, so nothing loads again between tests and
nothing is annotated by hand. Where the runner can keep modules loaded across
files, as Vitest does with `isolate: false`, they load once per worker; the
README says which files still need a worker of their own.

## Where a test starts

- What a module does as it loads is shared by every test: a `let` reassigned,
  a `Map` filled.
- What the test file writes as it is collected, in `beforeAll` and in
  `afterAll`, is shared by the tests that run after it in that file, as in a
  worker of its own.
- What a test and its `beforeEach` write is gone before the next test. Under
  Jest, what a test file's top-level `afterEach` writes stays for the tests
  after it.
- Test files are not rewritten, so a test file's own `let` carries whatever
  last wrote it, from a `beforeAll` or from the test before.
- Tests that run concurrently overlap, so the driver's one switch per test
  cannot tell them apart: each needs a session of its own, from
  `isolateConcurrentTests` under Jest or `isolateConcurrentEach` under Vitest.

## What it leaves shared, and says so

A `let` or `var` the module writes, and a declaration holding an object, an
array or a new `Map` or `Set`, that the module does not export are rewritten. A
function, a class and anything exported keep the bindings they always had, so a
component or a handler is the one every caller saw.

What it cannot rewrite safely it leaves shared, and names in a build warning:

```text
isolator: src/mode.ts:1 `mode` stays shared: an exported `let` is read by its importers as a live binding, which no getter can stand in for
```

The same goes for an object handed to another module as this one loads, since
that module holds the original, and for an instance of a class, which a test's
copy cannot be made of. Two kinds are shared on purpose: a declaration marked
`@isolator-ignore`, and a module its package lists in `sideEffects`, the field
bundlers already read to keep a module that does something as it loads, such as
a registry or a connection pool.

## State no module holds

`process.env`, a property added to `globalThis`, a pending timer and a listener
left on `document` live in no module, so the rewrite does not reach them.
`isolateEnv`, `isolateGlobals`, `isolateTimers` and `isolateListeners`, each
called once from a setup file that runs after the driver is installed, put
them back as the driver moves to the next test; inside a concurrent test's own
session they do not.

## What it does not catch

- A package under `node_modules` is never rewritten.
- A value a call built, such as `memoize(fn)`, stays as built when nothing
  writes it again; its module resets it with a reset handler of its own.
- A promise or a microtask queued at the end of a test still runs in the next.

For a leak that is left, [test order and shared state](flakiness.md#test-order-and-shared-state)
finds the test that wrote it instead of resetting it.

[`@variance-authority/isolator`](../packages/isolator/README.md) is the
reference: Jest, Vitest, Storybook, Rspack and webpack setup, every entry point,
and the full list of what it leaves shared. It also gives each request in Node
or React Server Components, and each story in Storybook, values of its own.
