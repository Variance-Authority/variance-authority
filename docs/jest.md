# Jest

[Variance Authority](README.md) records, for each Jest test, which lines of
your code it ran: [test-level coverage](test-level-coverage.md), kept per test
rather than merged into one report. One wrap around your `jest.config.mjs`
writes it. From that record a run leaves out the test files your change did not
reach, a [test story](test-stories.md) shows the calls one test made in order,
and visual review compares what your tests render with approved images, on your
machine and in CI with no hosted service. This page takes each in turn under
Jest 30: what it gives, what it needs beyond the wrap, and what Jest does not
get.

## Record which tests ran each line

Install the package and wrap the configuration you already have:

```bash
npm install --save-dev @variance-authority/sense @variance-authority/cli
```

```js
// jest.config.mjs
import { withTestSelection } from '@variance-authority/sense/jest';

export default withTestSelection({
  testEnvironment: 'jsdom',
  transform: {
    '\\.[jt]sx?$': ['@swc/jest', { jsc: { parser: { syntax: 'typescript', tsx: true } } }],
  },
  setupFilesAfterEnv: ['<rootDir>/test/setup.ts'],
});
```

Run `npx jest` as before. The wrap keeps each `transform` entry, a preset's
included, and places the probes in what your transformer wrote. `setupFiles`
and `setupFilesAfterEnv` keep their order and gain one file each, and reporters
gain one at the end; your classic coverage setup is untouched. Each case is
recorded, whichever registrar declared it. An async configuration is yours to
await: wrap the object it returns.

Jest does not say which config file it loaded, so name it in `before` in
`variance.config.json`, and a change to it runs the whole suite. A configuration with `projects` is
instrumented project by project, and a project named by path rather than
written inline is refused. Under Node 24 or newer, run a recorded suite with
`NODE_OPTIONS=--no-async-context-frame`, so Jest 30 releases the memory of each
finished test file. [Sense](../packages/sense/README.md#cut-a-jest-run-down-to-a-diff)
lists every option of the wrap.

`withJourneyCoverage`, from the same import, is a second wrap that records each
case into a journey file you name and writes no record for the run to select
from. A CI step after Jest finalizes the file, shards are stitched into one,
and `variance select --execution` prints the skip list from it. It is also the
one wrap that records what a service ran for a case that called it over HTTP.
[Record Jest journeys without selecting
tests](../packages/sense/README.md#record-jest-journeys-without-selecting-tests)
sets it up.

## Run only the tests a change reached

Set `VARIANCE_AUTHORITY_SINCE` on the same command, and the run leaves out every
test file the record shows never ran the code you changed since the last
recorded run:

```bash
VARIANCE_AUTHORITY_SINCE= npx jest
```

```text
variance-authority: selected 12 of 340
```

The wrap removes the files it leaves out in Jest's `filter`, after a `filter`
your configuration names and before `--shard`, so every shard sees the same
list. `--filter` or `--skipFilter` on the command line turns the selection off,
and stderr says so. A selection that
keeps no file runs none and passes. `VARIANCE_AUTHORITY_AT_DISTANCE=0-1` keeps
only the tests within one import of the change, the loop for each edit that
[run the tests an edit needs](test-an-edit.md) sets up. Watch mode does not
select.

### Skip the cases a change did not reach

Set `VARIANCE_AUTHORITY_GRAIN=case` beside it, and a kept file also skips the
cases that ran none of the code you changed:

```bash
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_GRAIN=case npx jest
```

A `jest-circus` handler marks them skipped before they run, as `it.skip` would,
and nothing is added to the command line. A file runs whole when the record
cannot say which of its cases the change reached. [Skip the cases your edit did not
reach](test-an-edit.md#skip-the-cases-your-edit-did-not-reach) lists every case
where a file still runs whole.

### Split the run across CI jobs

`--shard` on a wrapped configuration places whole test files by the time each
took on the last recorded run, longest first, so the shards finish close
together. With no recorded times it places them by count:

```bash
npx jest --shard 3/4
```

[Split a test suite across CI jobs](sharding.md) shows how a fresh CI checkout
gets the times from your mainline, and how to [keep Jest's transforms between
runs](sharding.md#keep-jests-transforms-between-runs) so each shard does not
compile every file again.

### When a left-out test could still have failed

A file is left out only when its last whole run covered none of the code you
changed, and when the record cannot answer, nothing is left out. The rule holds
because Jest gives each test file a module registry of its own, and nothing in
its configuration shares one between files. Each test file's record is checked
against that registry before it is written, and a module whose probes ran in
the file but which the record does not name fails the test file, naming it.

One gap is inside a file. A later case that got a result an earlier case of the
same file cached ran none of the function, so under case grain a change to that
function skips the later case. At file grain the file still runs, because the
earlier case selects it. [A result a cache
returned](selecting.md#a-result-a-cache-returned) says what closes it. [What a
skipped test promises](selection-safety.md) states the rule for every runner.

## Read what one test did

Name one test and set `VARIANCE_AUTHORITY_STORY=1`:

```bash
VARIANCE_AUTHORITY_STORY=1 npx jest src/cart.test.ts -t "removes the last item"
variance story
```

`variance` is the CLI, `@variance-authority/cli`. The story lists the calls of
your code the test made, in order, with the branches each one took. [Test
stories](test-stories.md) shows how to read one and compare two.

The same record answers questions in [test-level
coverage](test-level-coverage.md) — which tests walk this line, which tests do
the same work twice — and [review coverage](review-coverage.md) turns it into a
comment on each pull request naming the changed functions no test ran.

## Add visual review

Jest runs a test in `jsdom` or `node`, and that is its one way into visual
review: a test writes a capture of what it mounted, and a later `variance` run
paints every capture in one Chromium. The test stays without a browser, and
keeps its own assertions. Under Jest, install `jest-environment-jsdom` for the
environment. [Add visual review to the unit tests you already
have](start-unit.md) sets it up. It does not need the wrap above.

## What Jest does not get

- A browser inside the test: Jest has no browser mode, so visual review starts
  from a capture painted after the run, and a test story is of the code that ran
  in Node.
- Selection in watch mode, or under `--filter` or `--skipFilter` on the command
  line.
- A project named by path in `projects`: write it inline to have it recorded.

[Supported frameworks](supported-frameworks.md) puts Jest beside every other
runner.
