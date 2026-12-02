# Advanced tools

Beyond recording a suite and picking the tests a change needs, ten commands
each serve one subject of their own: reviewing a change, the cost of CI, visual
evidence, one recorded run, the reach of a suite, and the structure of the
code. They share nothing but being used less often. This page files each under
its subject, with one invocation, and links to the page that covers that
subject.

## Review a change: `janus`

- **Do the tests from before the change still pass on the code after it?**
  `variance janus --since main --file src/price.test.js -- node --test src/price.test.js`
  runs the old test file on the new code.
  [Run the old tests on the new code](old-tests-new-code.md) shows the run.

## Spend less on CI: `shards`, `job`

- **How many CI jobs should a suite split into?** `variance shards --suite unit --setup 90`
  reads the last recorded run, prints the shard count whose wait and setup cost
  least, and names the test file that sets the floor.
  [Split a suite across CI jobs](sharding.md) shows a build that uses it.
- **Can a build step be skipped when nothing it read changed?** `variance job
  --suite site-job -- yarn build` records the files a command and its children
  read, in any language, and `variance select --suite site-job` selects the
  job when one of them changed.
  [`job` in the CLI reference](../packages/cli/README.md#job-record-what-a-build-read)
  says what it needs and what the record misses.

## Index visual evidence: `collect`

- **Can a visual suite be indexed without taking screenshots?** `variance
  collect --shard 1/4 --out evidence-1.json` writes the suite index, the file
  that says which story or page renders which component, with no baseline and
  no image; `variance collect merge` folds the shards' parts into one index.
  [`collect` in the CLI reference](../packages/cli/README.md#collect-the-suite-index-without-a-visual-run)
  covers the parts and the merge.

## Read one recorded run: `trace`, `view`, `story`, `journeys`

- **Where did the time go?** `variance trace` prints a recorded Playwright run
  as [OTLP spans](trace.md) for any trace viewer.
- **What is in the record?** [`variance view`](view.md) writes the whole
  [execution record](execution-record.md) as one HTML page you open from disk.
- **What did one test run?** `variance story --name "cart > removes the last
  item"` lists the functions each line of the test first ran.
  [Read what one test ran](test-stories.md) shows how to record the full order,
  branches and values.
- **Where did two visual subjects go through a module differently?** `variance
  journeys --file app/src/components/CartCard.tsx` names the regions of a
  module that one subject, such as a Storybook story, ran and another did not.
  [The path an execution took](journeys.md) explains the record behind it.

## Measure what each suite reaches: `coverage`

- **How much of the code does each kind of suite run?** `variance coverage`
  counts the regions each suite ran, from the records the suites already wrote,
  and how many only one kind of suite runs.
  [Own fewer tests](own-fewer-tests.md) uses it to find tests to drop.

## Keep the structure you chose: `restrictions`

- **Does an import break a rule you set?** `variance restrictions` checks every
  import in the repository against the rules in `.relations.json` files, in one
  pass, without a lint run.
  [Restrictions say what is not allowed](boundaries.md#restrictions-say-what-is-not-allowed)
  shows the rules.
