# Rstest

[Variance Authority](README.md) records, for each Rstest test, which lines of
your code it ran: [test-level coverage](test-level-coverage.md), kept per test
rather than merged into one report. One wrap around your `rstest.config.ts`
writes it. From that record a run leaves out the test files your change did not
reach, a [test story](test-stories.md) shows the calls one test made in order,
and visual review compares what your tests render with approved images, on your
machine and in CI with no hosted service. This page takes each in turn under
Rstest: what it gives, what it needs beyond the wrap, and what Rstest does not
get.

## Record which tests ran each line

Install the package and wrap the configuration you already have:

```bash
npm install --save-dev @variance-authority/sense @variance-authority/cli
```

```ts
// rstest.config.ts
import { defineConfig } from '@rstest/core';
import { withTestSelection } from '@variance-authority/sense/rstest';

export default defineConfig(withTestSelection({
  globals: true,
  setupFiles: ['./test/setup.ts'],
}));
```

Run `npx rstest run` as before. The wrap adds a loader to `tools.rspack`, a
setup file and a reporter, and leaves your own in place and in order; your
classic coverage setup is untouched. Each case is recorded whether it imports
`it` and `test` from `@rstest/core` or takes them from `globals: true`. A test
file that runs in browser mode is recorded per file, not per case.

A configuration with `projects` is wrapped twice: each project, and the root.
Rstest does not say which config file it loaded, so pass its path in the
wrap's second argument, `withTestSelection(config, { preconditions:
['rstest.config.ts'] })`: a file named there runs every test when it changes. [Sense](../packages/sense/README.md#cut-an-rstest-run-down-to-a-diff)
lists every option of the wrap and what a `--reporter` on the command line does
to it.

## Run only the tests a change reached

Set `VARIANCE_AUTHORITY_SINCE` on the same command, and the run leaves out every
test file the record shows never ran the code you changed since the last
recorded run:

```bash
VARIANCE_AUTHORITY_SINCE= npx rstest run
```

```text
variance-authority: selected 12 of 340
```

The wrap adds the files it leaves out to the project's `exclude` before Rstest
plans its run, so they never start. A selection that keeps no file runs none and
passes. Under `projects`, each wrapped project selects from its own files and
prints its own line. `VARIANCE_AUTHORITY_AT_DISTANCE=0-1` keeps only the tests
within one import of the change, the loop for each edit that [run the tests an
edit needs](test-an-edit.md) sets up. Watch mode does not select.

### Skip the cases a change did not reach

Not under Rstest: a kept file runs whole. `VARIANCE_AUTHORITY_GRAIN=case` fails
the run rather than run more than it asked for. Vitest and Jest skip cases; see
[skip the cases your edit did not
reach](test-an-edit.md#skip-the-cases-your-edit-did-not-reach).

### Split the run across CI jobs

Rstest's own `--shard` divides the kept files, as it divides any, by count. It
does not take placement by recorded time from Variance Authority, which Vitest,
Jest and Playwright do; [split a test suite across CI jobs](sharding.md) sets
that up for them.

### When a left-out test could still have failed

A file is left out only when its last whole run covered none of the code you
changed, and when the record cannot answer, nothing is left out. The rule holds
because Rstest gives each test file a module graph of its own by default
(`isolate: true`). With `isolate: false`, a file that only reads a value another
file's evaluation left is not seen to use it, and a change there can leave it
out. Keep `isolate: true`, or declare the `symbol` grain, which selects from
imports instead of from what ran and finds every test that imports the change: [a record needs a module graph per test
file](selecting.md#a-record-needs-a-module-graph-per-test-file) shows both. [What a
skipped test promises](selection-safety.md) states the rule for every runner.

## Read what one test did

Name one test and set `VARIANCE_AUTHORITY_STORY=1`:

```bash
VARIANCE_AUTHORITY_STORY=1 npx rstest run src/cart.test.ts -t "removes the last item"
variance story
```

`variance` is the CLI, `@variance-authority/cli`. The story lists the calls of
your code the test made, in order, with the
branches each one took. In browser mode, each statement of the test opens what
the page did next. [Test stories](test-stories.md) shows how to read one and
compare two.

The same record answers questions in [test-level
coverage](test-level-coverage.md) — which tests walk this line, which tests do
the same work twice — and [review coverage](review-coverage.md) turns it into a
comment on each pull request naming the changed functions no test ran.

## Add visual review

Rstest runs a test two ways, and each is its own way into visual review:

- **In `jsdom` or `node`**, a test writes a capture of what it mounted, and a
  later `variance` run paints every capture in one Chromium. The test stays
  without a browser.
- **Under `@rstest/playwright`**, the test observes the page it already drives,
  the verdict is an assertion Rstest reports, and `-u` approves a change.

[Add visual review to an Rstest suite](start-rstest.md) sets up both, and says
which to choose for a suite. Neither needs the wrap above.

## What Rstest does not get

- Skipping cases inside a kept file: Rstest runs it whole.
- Shard placement by recorded time: Rstest's `--shard` divides by count.
- Selection in watch mode.

[Supported frameworks](supported-frameworks.md) puts Rstest beside every other
runner.
