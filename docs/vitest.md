# Vitest

[Variance Authority](README.md) records, for each Vitest test, which lines of
your code it ran: [test-level coverage](test-level-coverage.md), kept per test
rather than merged into one report. One wrap around your `vitest.config.ts`
writes it. From that record a run leaves out the test files your change did not
reach, a [test story](test-stories.md) shows the calls one test made in order,
and visual review compares what your tests render with approved images, on your
machine and in CI with no hosted service. This page takes each in turn under
Vitest 4.1 and later: what it gives, what it needs beyond the wrap, and what
Vitest does not get.

## Record which tests ran each line

Install the package and wrap the configuration you already have:

```bash
npm install --save-dev @variance-authority/sense @variance-authority/cli
```

```ts
// vitest.config.ts
import { defineConfig } from 'vitest/config';
import { withTestSelection } from '@variance-authority/sense/vitest';

export default withTestSelection(
  defineConfig({
    test: { include: ['src/**/*.test.ts'] },
  }),
);
```

Run `npx vitest run` as before. The wrap adds a plugin, a setup file, a case
runner, a sequencer and a reporter, and leaves your own plugins, setup files and
reporters in place; your classic coverage setup is untouched. In Node, each
case is recorded. A test file that runs in browser mode is recorded per file,
not per case.

The config file Vite loaded, the local modules it imports and your setup files
become preconditions on their own, so a change to one of them runs every test
it governs. A configuration with `projects` is wrapped in two places: each
project, since a Vitest project inherits neither plugins nor setup files, and
the root, for the reporter that folds the run. A root-only wrap records nothing
and says so on the way out: `instrumented 0 modules across N test file(s)`.
[Sense](../packages/sense/README.md#options-on-the-vitest-seam) lists every
option of the wrap, and what a plugin that returns no source map does to it.

## Run only the tests a change reached

Set `VARIANCE_AUTHORITY_SINCE` on the same command, and the run leaves out every
test file the record shows never ran the code you changed since the last
recorded run:

```bash
VARIANCE_AUTHORITY_SINCE= npx vitest run
```

```text
variance-authority: selected 12 of 340
```

The wrap removes the files it leaves out in a `sequence.sequencer` that wraps
the one your configuration names, before Vitest starts any of them. A selection
that keeps no file runs none and passes. `VARIANCE_AUTHORITY_AT_DISTANCE=0-1`
keeps only the tests within one import of the change, the loop for each edit
that [run the tests an edit needs](test-an-edit.md) sets up. Watch mode does
not select.
[Let the runner skip them](../packages/sense/README.md#let-the-runner-skip-them)
gives every variable and every line the run prints.

### Skip the cases a change did not reach

Set `VARIANCE_AUTHORITY_GRAIN=case` beside it, and a kept file also skips the
cases that ran none of the code you changed:

```bash
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_GRAIN=case npx vitest run
```

The skipped cases show as skipped, as `it.skip` shows them. A file runs whole
when the record cannot say which of its cases the change reached, and a file in
browser mode, which is recorded per file, always runs whole. [Skip the cases
your edit did not reach](test-an-edit.md#skip-the-cases-your-edit-did-not-reach)
lists every case where a file still runs whole.

### Split the run across CI jobs

`--shard` on a wrapped configuration places whole test files by the time each
took on the last recorded run, longest first, so the shards finish close
together. With no recorded times it places them by count:

```bash
npx vitest run --shard 3/4
```

[Split a test suite across CI jobs](sharding.md) shows how a fresh CI
checkout gets the times from your mainline.

### When a left-out test could still have failed

A file is left out only when its last whole run covered none of the code you
changed, and when the record cannot answer, nothing is left out. The rule holds
because Vitest gives each test file a module graph of its own by default
(`isolate: true`), in Node and in browser mode. With `isolate: false` or
`--no-isolate`, a file that only reads a value another file's evaluation left is
not seen to use it, and a change there can leave it out. Keep `isolate: true`,
or declare the `symbol` grain, as [a record needs a module graph per test
file](selecting.md#a-record-needs-a-module-graph-per-test-file) explains. To run
a configuration that shares modules over the same selection, give its wrap
`record: false`: it selects and places from the record and writes nothing.

Under case grain, one more gap applies: a later case of a kept file that got a
result an earlier case cached ran none of the function, so a change to it skips
that case. [A result a cache returned](selecting.md#a-result-a-cache-returned)
says what closes it. [What a skipped test promises](selection-safety.md) states
the rule for every runner.

## Read what one test did

Name one test and set `VARIANCE_AUTHORITY_STORY=1`:

```bash
VARIANCE_AUTHORITY_STORY=1 npx vitest run src/cart.test.ts -t "removes the last item"
variance story
```

`variance` is the CLI, `@variance-authority/cli`. The story lists the calls of
your code the test made, in order, with the branches each one took. Browser mode
needs nothing more, and there each statement of the test opens what the page did
next. [Test stories](test-stories.md) shows how to read one and compare two.

The same record answers questions in [test-level
coverage](test-level-coverage.md) — which tests walk this line, which tests do
the same work twice — and [review coverage](review-coverage.md) turns it into a
comment on each pull request naming the changed functions no test ran.

## Add visual review

Vitest runs a test two ways, and each is its own way into visual review:

- **In `jsdom`**, a test writes a capture of what it mounted, and a later
  `variance` run paints every capture in one Chromium. The test stays without a
  browser. [Add visual review to the unit tests you already
  have](start-unit.md) sets it up.
- **In browser mode**, `@variance-authority/vitest-browser` reads the subtree
  the test already mounted, the Vitest process paints it and compares it with
  the approved image, the verdict is an assertion Vitest reports, and `-u`
  approves a change. [Add one baseline comparison to a Vitest browser-mode
  test](start-vitest-browser.md) sets it up.

Neither needs the wrap above.

## What Vitest does not get

- Recording each case in browser mode: a file in a page is recorded whole, and
  runs whole under case grain.
- Probes placed after your plugins in browser mode: a compiler that reads syntax
  reads the probes there.
- Selection in watch mode.

[Supported frameworks](supported-frameworks.md) puts Vitest beside every other
runner.
