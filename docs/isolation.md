# The isolator: module state, one value per test

A module-level variable outlives the test that changed it, so a suite passes in
the order it was written and fails in another. The isolator,
`@variance-authority/isolator`, rewrites each module at build time so that its
mutable state has one value per test. A module still loads once; each test
reads its own copy, starting from what the module held when it finished
loading. You add it as a plugin, or a transformer, to the runner you have. It
is experimental: what the rewrite costs a hot path is not measured.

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
reads what the first left:

```text
 × a fresh counter counts one too 2ms
AssertionError: expected 2 to be 1 // Object.is equality
```

Add the plugin, and a setup file that tells the isolator where one test ends
and the next begins. That signal comes from
[`@variance-authority/ioc`](https://variance-authority.dev/reference/packages/ioc):
a module registers a reset hook with it, and its driver, installed into the
runner's `beforeEach`, calls every registered hook before each test. The
isolator's runtime registers one hook that resets every module it rewrote.
Under Jest the plugin is a transformer instead, and the setup file installs the
same driver:

```js
// vitest.config.js
import { isolator } from '@variance-authority/isolator/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({ plugins: [isolator()], test: { setupFiles: ['./reset.setup.js'] } });
```

```js
// reset.setup.js
import { configureResetHandler } from '@variance-authority/ioc/reset/setup';
import { afterEach, beforeEach } from 'vitest';

configureResetHandler(beforeEach, afterEach);
```

The test file and `counter.js` are unchanged:

```text
 ✓ src/counter.test.js > the first call counts one 1ms
 ✓ src/counter.test.js > a fresh counter counts one too 0ms
```

## Why not load the modules again

Vitest's `isolate: true`, like a fresh worker per file, loads every module
again for each test file: everything resets, and every file pays for the load.
Calling `vi.resetModules()` between tests loads them again per test, and splits
a singleton two modules shared into two objects. A reset hook per variable,
written with ioc, is exact and cheap, and nobody writes hundreds of them.

The isolator writes those hooks at build time. Each rewritten variable is read
through a small object per module that holds one set of values for each test,
so nothing loads again and nothing is annotated by hand.

## Where a test starts

- What a module does as it loads is shared by every test: a `let` reassigned,
  a `Map` filled.
- What the test file writes as it is collected and in `beforeAll` is shared by
  every test in that file, as in a worker of its own.
- What a test and its `beforeEach` write is gone before the next test.
- Test files are not rewritten, so a test file's own `let` still carries what a
  `beforeAll` set.

## What it leaves shared, and says so

A `let` the module writes, and a declaration holding an object, an array or a
new `Map` or `Set`, are rewritten. A function, a class and anything exported
keep the bindings they always had, so a component or a handler is the one every
caller saw.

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
called once from setup, put them back after each test.

## What it does not catch

- A package under `node_modules` is never rewritten.
- A value a call built, such as `memoize(fn)`, stays as built when nothing
  writes it again; its module resets it with a hook of its own.
- A promise or a microtask queued at the end of a test still runs in the next.

For a leak that is left, [test order and shared state](flakiness.md#test-order-and-shared-state)
finds the test that wrote it instead of resetting it.

[`@variance-authority/isolator`](../packages/isolator/README.md) is the
reference: Jest, Vitest, Storybook, Rspack and webpack setup, every entry point,
and the full list of what it leaves shared. It also gives each request in Node
or React Server Components, and each story in Storybook, values of its own.
