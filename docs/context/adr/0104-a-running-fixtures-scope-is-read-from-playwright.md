# ADR-0104 — a running fixture's scope is read from Playwright's own state

**Status:** accepted
**Date:** 2026-12-23
**Relates to:** issue 2651,
[`preconditions.ts`](../../../packages/playwright-test/src/preconditions.ts),
[`documents.ts`](../../../packages/playwright-test/src/documents.ts),
[spec 0093](../../specs/0093-a-case-names-its-preconditions.md)

## Context

With `heads`, what a service ran for a request is charged to the test that
sent it. A worker fixture is shared by every spec of its worker, so what it asks
for counts for all of them. Playwright sets one up when a test first needs it,
and tears it down after a failed test while that test still runs, so
`test.info()` names one test for both kinds of fixture. Charged to that test, a
worker fixture's request leaves the other specs without the lines it ran, and
they are skipped when those lines change.

Nothing public tells the two apart. Asked inside the setup and the teardown of a
worker fixture and of a test fixture, on Playwright 1.64.1 and on 1.55.0, the
oldest version supported, no member of `TestInfo` or `WorkerInfo` differs by
scope or names one. A reporter's `TestStep` has the fixture's title and
location and no scope, and arrives in another process.

`preconditions.ts` already read the worker's private state to say which
`describe` declared a hook, and no record had decided that it may.

## Decision

**The scope stays Playwright's answer, and we read it where Playwright keeps
it.** Its own `FixturePool` resolves the declarations of the tests the worker
loaded, overrides included, and the scope is the one it gives. `variance`
parses no fixture and resolves none.

What we do ourselves is find the running fixture among those declarations, by
the title and the location Playwright gives in
`_timeoutManager._running.runnable.fixture`. Playwright keeps no link from one to
the other.

The answer decides one thing: which specs a request is charged to. It never
decides how a case is collected, ordered or run.

An answer that cannot be read keeps specs, and never skips one:

- A fixture that matches no declaration, a declaration without its scope, name or
  location, and a resolver that is missing or has another shape: the fixture
  counts as the worker's.
- No running fixture named while one of ours runs: every spec of a run with
  `heads` is incomplete, and the run says why.
- No `_timeoutManager._running.runnable` at all: the test fails at setup, and
  the error names the internal and the Playwright version.

## Consequences

- A Playwright release that moves this state makes specs run that could have been
  skipped. `preconditions.test.ts` and `documents.test.ts` have a case for each
  shape above.
- A new private read needs a reason of its own: this decision covers the scope of
  the running fixture, not Playwright's state at large.
- When Playwright publishes the scope of the running fixture, read that and
  delete `runsForWorker`'s matching.
