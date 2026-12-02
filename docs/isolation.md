# The isolator: module state, one value per session

A module-level variable outlives the test that changed it, so a suite passes in
the order it was written and fails in another. The usual cures load every module
again for each test file, or ask each module for a reset handler that somebody
has to write. The isolator, `@variance-authority/isolator`, does neither: at
build time it moves each module's mutable state into a frame that keeps one set
of values per *session*. A module loads once, and every test, request or story
reads its own copy, starting from what the module held when it finished
loading. It is experimental: what the frame costs a hot path is not measured.

## A counter that remembers the test before

```js
// src/counter.js
let count = 0;

export const next = () => {
  count += 1;
  return count;
};
```

Two tests each expect a fresh counter to count `1`. Run in one file, the second
reads what the first left:

```text
 × a fresh counter counts one too 2ms
AssertionError: expected 2 to be 1 // Object.is equality
```

Add the isolator's Vitest plugin to the config, with ioc's reset driver in the
setup file as the reference shows, and both pass. The test file and `counter.js` are the same; what the build hands the
runner is not.

## Load once, give each session its own values

Loading every module again for each test file, as Vitest's `isolate: true` or a
fresh worker does, resets everything and pays for it in every file. Calling
`vi.resetModules()` resets more often and splits a singleton two modules shared
into two objects. A reset handler per variable, through
[`@variance-authority/ioc`](https://variance-authority.dev/reference/packages/ioc),
is exact and cheap, and stops working in a codebase with hundreds of variables
nobody is going to annotate.

The isolator writes those handlers for you. Every place that reads a rewritten
variable reads it from the frame, and the frame answers with the current
session's value. The environment says what a session is:

- in a test run, each test, through ioc's reset driver;
- in Node, `isolated(fn)`, carried through every `await`;
- in React Server Components, the request;
- in a browser or a Storybook page, the run since the last `nextSession()`.

## A session starts where the module finished loading

What a module does as it loads belongs to every session: a `let` reassigned, a
handler pushed, a `Map` filled. A test starts from that, plus what its own file
wrote while it was collected and in its `beforeAll` hooks, as it would in a
worker of its own. What the test and its `beforeEach` write is gone before the
next test. Test files are not rewritten, so a test file's own `let` still
carries what a `beforeAll` set.

## Only what a session can change moves

A `let` the module writes, and a declaration holding an object, an array or a
new `Map` or `Set`, move into the frame. A function, a class and anything
exported keep the bindings they always had, so a component or a handler is the
one every caller saw.

What it cannot rewrite safely it leaves shared, and says so as a build warning,
the line it left and why:

```text
isolator: src/mode.ts:1 `mode` stays shared: an exported `let` is read by its importers as a live binding, which no getter can stand in for
```

An exported `let`, an object handed to another module as this one loads, and an
instance of a class are left this way. A declaration marked `@isolator-ignore`,
and a module its package lists in `sideEffects`, stay shared on purpose: a
connection pool or a registry is meant to be one.

## State no module owns

`process.env`, a property a test puts on `globalThis`, a timer still pending
and a listener left on `document` live outside any module. Each has a function
that isolates it per session from the call on: `isolateEnv`, `isolateGlobals`,
`isolateTimers` and `isolateListeners`. They are opt-in, called once from setup.

## What stays outside

A package under `node_modules` is never rewritten, and neither is a value a
call built, such as `memoize(fn)`, when nothing writes it again; its module
says how to reset it with ioc. A promise or a microtask queued at the end of a
test still runs in the next. For what is left, a second reading names the
writer instead of resetting it:
[test order and shared state](flakiness.md#test-order-and-shared-state).

[`@variance-authority/isolator`](../packages/isolator/README.md) is the
reference: Jest, Vitest, Storybook, Rspack and webpack setup, every entry point,
and the full list of what it leaves shared.
