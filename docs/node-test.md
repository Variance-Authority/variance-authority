# `node:test`

[Variance Authority](README.md) records, for each `node:test` case, which lines
of your code it ran: [test-level coverage](test-level-coverage.md), kept per
case rather than merged into one report. `runNodeTest` runs your `node:test`
files and writes it, and from that record it leaves out the files a change did
not reach. It is one script that replaces the `node --test` command, so nothing
in your test files changes. This page takes each capability in turn under
`node:test`: what it gives, what it needs beyond the script, and what
`node:test` does not get.

Bun's `bun test` is not recorded; [Bun is not recorded](#bun-is-not-recorded)
says why and what runs instead.

## Record which tests ran each line

Install the package, which needs Node 22.15 or newer:

```bash
npm install --save-dev @variance-authority/sense
```

Write the script that runs the suite:

```js
// scripts/test.mjs
import { runNodeTest } from '@variance-authority/sense/node-test';

const { passed } = await runNodeTest({
  files: ['test/alpha.test.mjs', 'test/beta.test.cjs'],
});
process.exitCode = passed ? 0 : 1;
```

```bash
node scripts/test.mjs
```

It runs each file in its own process, as `node --test` does with its default
isolation, and writes the suite's [execution record](execution-record.md).
`node:test` has no config file for a wrap to go in, so this script is where the
record is turned on. Test files can be ES modules or CommonJS.

A case is recorded under the `describe` blocks around it and its own name, such
as `label > takes the alpha path`. A hook, and a subtest started inside a case,
runs as it does without the record and has no row of its own. A file that
fails, or whose process dies, is recorded as incomplete, and an incomplete file
is run by every later selection.

`runNodeTest` takes the same options as the [other runners'
recording](../packages/sense/README.md#record-a-runner-this-package-has-no-seam-for),
such as `suite` and `root`.

### Bun is not recorded

`bun test` runs `node:test`-style files, but the record cannot attach to it. The
recording loads each test file through `module.registerHooks`, which Bun does
not have, so `runNodeTest` stops under Bun with
`Export named 'registerHooks' not found in module 'node:module'`.

Until a Bun seam exists, record the suite under Node with the script above and
keep `bun test` as the runner you ship with. A file that imports only
`node:test` and `node:assert` runs under both.

## Run only the tests a change reached

Set `VARIANCE_AUTHORITY_SINCE` on the same command:

```bash
VARIANCE_AUTHORITY_SINCE=origin/main node scripts/test.mjs
```

```text
variance-authority: selected 1 of 2
```

The files the record proves the diff did not reach are not started.

The record answers for the commit it was made at. Run the suite without
`VARIANCE_AUTHORITY_SINCE` on your mainline after a merge, so the next diff is
read against a record of the code it starts from. [Run the tests an edit
needs](test-an-edit.md) walks through the loop.

### Skip the cases a change did not reach

Not under `node:test`: it runs a kept file whole, so
`VARIANCE_AUTHORITY_GRAIN=case` is refused here rather than read as honoured.
Vitest and Jest skip cases, and [skip the cases your edit did not
reach](test-an-edit.md#skip-the-cases-your-edit-did-not-reach) shows how.

### Split the run across CI jobs

Not under `node:test`: no file is placed on a shard by recorded time. Vitest,
Jest and Playwright do that, and [split a test suite across CI
jobs](sharding.md) shows the setup.

### When a left-out test could still have failed

No case is known where `node:test` leaves out a file that would have failed:
each file runs in its own process, and a kept file runs whole. A file the record
has no row for, or whose row is incomplete, runs. [What a skipped test
promises](selection-safety.md) states the rule for every runner.

## Read what one test did

`node:test` gets [test stories](test-stories.md#record-one): set
`VARIANCE_AUTHORITY_STORY=1` on the script for one file.

`variance covering` names the tests that ran a function:

```bash
variance covering --file src/label.cjs --function label
```

## Add visual review

Not under `node:test`: no page sets visual review up for it. [Add visual review
to the unit tests you already have](start-unit.md) sets it up under Vitest, Jest
and Rstest.

## What `node:test` does not get

- Skipping cases inside a kept file: a kept file runs whole.
- Shard placement by recorded time.
- A documented setup for visual review.

[Supported frameworks](supported-frameworks.md) puts `node:test` beside every other
runner.
