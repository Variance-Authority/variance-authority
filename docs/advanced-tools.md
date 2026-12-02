# Advanced tools

The everyday commands record a suite, pick the tests a change needs, and say
which tests covered a line. Ten more commands answer narrower questions, and
this page lists each by the question it answers: `janus` runs a change's old
tests on its new code; `shards`, `collect` and `job` split CI work and skip what
a change did not touch; `trace`, `view`, `story` and `journeys` show one
recorded run; `coverage` and `restrictions` count what each suite runs and check
imports against your rules. Each entry gives one invocation and links to the
page that explains the command in full. `janus` has no other page, so it is
explained here, with a run.

## `janus`: run the old tests on the new code

A change that rewrites code and its tests together can pass because the tests
were rewritten to agree with the code. `variance janus` answers a different
question than the green run: do the tests as they stood **before** the change
still pass on the code **after** it?

Take a basket whose empty total was `0`. A change makes it `undefined`, and
edits the test to expect `undefined`. On the branch the suite is green. Roll the
test file back to `main` and run it on the changed code:

```bash
variance janus --since main --file src/price.test.js -- node --test src/price.test.js
```

```text
✖ an empty basket costs nothing (0.490292ms)
ℹ tests 1
ℹ pass 0
ℹ fail 1
```

The command exits `1`, as `node --test` did. The failure is the answer: the
change broke the behaviour the old test pinned. Either that is a defect, or it
is the point of the change and belongs in the pull request's description.

- **What it rolls back.** Each `--file` is read at its text at the merge base
  with `--since`. Every other file is the checkout's. A file the change deleted
  is served at its old text, and a file it added is hidden, so naming every file
  of a commit rolls the whole commit back.
- **What it writes.** Nothing. There is no second checkout, copy or worktree:
  the files are served to every Node process the command starts, so the run
  starts as fast as the command does, and a killed run leaves the checkout as it
  was.
- **When the run is not the base's.** A run in which no process read a file it
  was served cannot have run that file's old text. `janus` then fails, even
  when the command passed, and names the file:

  ```text
  Not the base's run: no process read this file as of `main`, so what ran is not shown to be the base's:
    src/price.test.js
  Run the tests these files hold, or a runner that reads them through Node.
  ```

- **Which runners it serves.** Jest, Vitest, Playwright Test and `node:test`
  read test files through Node, and run the old text. Rstest compiles test files
  through Rspack, which reads them itself, so every Rstest run fails as unread.
  Jest 30 and Vitest on Vite 8 resolve imports below Node: under them a deleted
  module is named unread, and an added one is not hidden. Under those two, name
  only files the change edited, and the run is the base's.

[`janus` in the CLI reference](../packages/cli/README.md#janus-the-old-tests-on-the-new-code)
lists the refusals and how the files are served.

## `shards`, `collect`, `job`: plan and record CI work

- **How many CI jobs should a suite split into?** `variance shards --suite unit --setup 90`
  reads the last recorded run and prints the shard count whose wait and setup
  cost least, and names the test file that sets the floor.
  [Split a suite across CI jobs](sharding.md) shows a build that uses it.
- **Can a visual suite be indexed without taking screenshots?** `variance
  collect --shard 1/4 --out evidence-1.json` writes the suite index, the file
  that says which story or page renders which component, with no baseline and
  no image; `variance collect merge` folds the shards' parts into one index.
  [`collect` in the CLI reference](../packages/cli/README.md#collect-the-suite-index-without-a-visual-run)
  covers the parts and the merge.
- **Can a build step be skipped when nothing it read changed?** `variance job
  --suite site-job -- yarn build` records the files a command and its children
  read, in any language, and `variance select --suite site-job` then runs the
  job only when one of those files changed.
  [`job` in the CLI reference](../packages/cli/README.md#job-record-what-a-build-read)
  says what the record misses.

## `trace`, `view`, `story`, `journeys`: read one recorded run

- **Where did the time go?** `variance trace` prints a recorded run as
  [OTLP spans](trace.md) — the run, each test file, its phases and its cases —
  for any trace viewer.
- **What is in the record?** [`variance view`](view.md) writes the whole
  [execution record](execution-record.md) as one HTML page you open from disk.
- **What did one test run, in order?** `variance story --name "cart > removes
  the last item"` prints the functions one case ran, the branches it took and
  the values it was handed. [Read what one test ran](test-stories.md) explains
  the steps.
- **Where did two visual subjects go through a module differently?** `variance
  journeys --file app/src/components/CartCard.tsx` names the regions of a
  module that one subject, such as a Storybook story, ran and another did not. [The path an execution took](journeys.md)
  explains the record behind it.

## `coverage`: count what each kind of suite runs

- **How much of the code does each kind of suite run?** `variance coverage`
  counts the regions each suite ran, from the records the suites already wrote,
  and how many only one kind of suite runs.
  [Coverage in the CLI reference](../packages/cli/README.md#coverage-how-much-each-kind-of-suite-runs-and-what-changed-it)
  lists its formats, and [own fewer tests](own-fewer-tests.md) uses it to find
  tests to drop.
## `restrictions`: check imports against your rules

- **Does an import break a rule you set?** `variance restrictions` checks every
  import in the repository against the rules in `.relations.json` files, in one
  pass, without a lint run.
  [Restrictions say what is not allowed](boundaries.md#restrictions-say-what-is-not-allowed)
  shows the rules.
