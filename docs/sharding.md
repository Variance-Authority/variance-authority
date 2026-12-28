# Split a test suite across CI jobs

Shard a [supported](supported-frameworks.md#split-a-run-across-ci-jobs) suite with `--shard k/n`, and each shard takes whole test files by how long they took on the last recorded run, not by
how many there are. Each file is handed out in turn, longest first, to the shard with
the least time so far, so the shards finish close together, and each shard also
[picks the order it starts them in](#what-order-a-shard-starts-its-files-in).
Shards that read one record at one commit run every file in exactly one shard,
without talking to each other, and a shard run again takes the files it took.

Here is this repository's unit suite, 782 test files and 3,259 s of test time,
on four shards:

| Placed by | Shard 1 | Shard 2 | Shard 3 | Shard 4 |
|---|---|---|---|---|
| Vitest's `--shard`, by count | 196 files, 733 s | 196 files, 619 s | 196 files, 1,092 s | 194 files, 815 s |
| the time each file took | 195 files, 815 s | 196 files, 815 s | 195 files, 815 s | 196 files, 815 s |

By count, the four shards are 473 s apart, and the build waits for the slowest
one. The times are from the [execution record](execution-record.md) at commit
`789bdbddee97`, on one Apple M4 Pro, darwin/arm64. New here? Start with
[your first run](start.md).

## Turn it on in a Vitest, Jest or Playwright config

A config wrapped by `withTestSelection` already places `--shard`; there is
nothing else to set. [Cut a Vitest run down to a diff](../packages/sense/README.md#cut-a-vitest-run-down-to-a-diff)
and [Cut a Jest run down to a diff](../packages/sense/README.md#cut-a-jest-run-down-to-a-diff)
show the wrap. In Playwright, it is the same `withTestSelection`, from
[`@variance-authority/playwright-test`](../packages/playwright-test/README.md#place-a-shard-by-whole-files).
Run the shards as you do now:

```bash
npx vitest run --shard 3/4
npx jest --shard 3/4
npx playwright test --shard 3/4
```

Before the first file starts, the shard prints what it was given and which
record placed it:

```text
variance-authority: shard 3/4 by the times recorded at 789bdbddee97: 195 of 782 files, 814.8 s (shards 814.8 s to 814.8 s)
```

The times come from the record every run of the suite writes. On your machine
that is your checkout's own. A fresh CI checkout has none, so for its shards to
place by time, your mainline has to publish one:

1. On a push to your mainline, keep each shard's record as an artifact. A
   wrapped configuration writes it under
   `node_modules/.cache/variance-authority/test-selection/`, at
   `<repository>/suites/<name>/coverage.bin` for a
   [declared suite](execution-record.md#one-record-for-each-suite), or
   `<repository>/coverage.bin` when you declare none. `<repository>` is a
   digest of the checkout's path as seen from the cache directory, which is the
   same on every runner of one workflow; a job that keeps its cache somewhere
   else relative to its checkout looks under another name and finds nothing. Upload the `test-selection` directory whole, as
   [a suite with no run report](sharing.md#a-suite-with-no-run-report) does.
2. Publish them with `variance share --publish <records>`, to the
   [share](sharing.md), the store CI keeps each run's record in. It folds the
   shards of each suite into the record one unsharded run would have written,
   carrying nothing of the mainline's last one, and publishes every suite the
   root config gives `"carry": "share"`.
   [A suite with no run report](sharing.md#a-suite-with-no-run-report) is that
   job, step by step.

Every later build that branches from that commit reads it, and its shard jobs
download nothing for it. A shard with no record of its own asks the share for
the mainline's record when it starts and keeps it under
`node_modules/.cache/variance-authority/share/read/<suite>/`. The asking is
done by `@variance-authority/cli`, so the project installs it, and the suite
needs `"carry": "share"` beside a `share` section in `variance.config.json`.
[A suite your checkout has not recorded](sharing.md#a-suite-your-checkout-has-not-recorded)
covers which record is read when. Until a record is published, the shards are
placed as [when nothing is recorded](#when-nothing-is-recorded) shows. Each
shard asks for itself here; to hold a build and its re-runs to one record, have
[one job ask for all of them](#run-a-failed-shard-again).

## When nothing is recorded

The first build of a suite and a build whose share holds no record of it
both start without timings. Shards that agree there is no record use file count.

- **The shard places by file count.** It prices every file the same, places
  them by the same rule, and prints why on its line:

  ```text
  variance-authority: shard 1/2 by file count: 2 of 3 files; no times at node_modules/.cache/variance-authority/test-selection/…/coverage.bin: nothing is recorded there
  ```

  No shard is left empty while there are as many files as shards.
- **A shard with no file passes.** With fewer files than shards, some shard
  takes none, and it passes under every runner. For Jest and Vitest,
  `withTestSelection` sets `passWithNoTests` when the command line has
  `--shard` and your configuration does not set it, so a run with no shard and
  no selection that finds no file still fails. A selected Jest run that found no
  file at all fails on every shard: the fault is in the configuration, not the
  split. `--testSequencer` on the command line takes the flag from a selected
  Jest run, so an empty shard fails there too.
- **A shard that cannot read the record fails.** A share that does not answer,
  or a record that is there and does not read, stops the shard before any test
  runs, and the error names what failed. Another shard may have read it, and
  the two would place different files. A shard handed the planner's reading
  also stops if its placement record differs from the planner's, including
  when only one of the two found a record. Retry with the record the planner
  used.
- **`variance shards` answers one shard.** [Choose how many shards](#choose-how-many-shards)
  counts by the times, so with none it answers one and says so. Pass
  `--unrecorded <n>` to start `n` shards until there are times.

A test file the record has not seen yet, such as one added on your branch,
does not make the shard place by count. It is priced at the median of the files
the record has, so new files do not all land on one shard.

## Run a failed shard again

Shards that read different records split differently, so a file can run in two
shards or in none. A shard that asks the share for itself reads what the share
holds at that moment: a publish between two shards' starts gives them two
records, and a shard run again after your mainline moved reads a newer one than
the first attempt did. It could take files no other shard took, or leave out the
one that failed.

So one job asks once and hands what it read to every shard. `carry hand` reads
the share into a directory, the artifact carries it, and `carry receive` lays it
down for the shard:

```yaml
jobs:
  plan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - run: npm ci
      - run: npx --no-install variance index --fast-index
      - run: npx --no-install variance carry hand "$RUNNER_TEMP/base"
      - uses: actions/upload-artifact@v7
        with:
          name: variance-base
          path: ${{ runner.temp }}/base
          retention-days: 30
          if-no-files-found: error
      - uses: actions/upload-artifact@v7
        if: github.event_name == 'pull_request'
        with:
          name: variance-reading
          path: ${{ runner.temp }}/reading
          retention-days: 30
          if-no-files-found: error

  test:
    needs: plan
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1/4, 2/4, 3/4, 4/4]
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - run: npm ci
      - uses: actions/download-artifact@v8
        with:
          name: variance-base
          path: ${{ runner.temp }}/base
      - run: npx --no-install variance carry receive "$RUNNER_TEMP/base"
      - run: npx vitest run --shard ${{ matrix.shard }}
```

`variance index --fast-index` reads your imports once, in `plan`. `carry hand`
then hands each test file's distance from the change with the times, so every
shard can [start the files nearest the change first](#what-order-a-shard-starts-its-files-in)
without an index of its own. The last step is your runner's own shard command: `npx jest --shard` and
`npx playwright test --shard` take the same `${{ matrix.shard }}`.

A shard run again now selects what it selected the first time. Selection takes
the commit, the shard's number and the record, and none of them changes on a
re-run: the re-run downloads the artifact the first attempt uploaded, and
`carry receive` lays it down however far your mainline has moved. Give `plan` the
share's token: what it could not read is the answer every shard gets, and they
run what a suite with no record runs.

The artifact has to outlast the run. GitHub re-runs a job for 30 days, so
`retention-days: 30` keeps it for all of them. A shard whose artifact is gone
stops at the download, rather than place its files by another record. Run the
whole build again then, `plan` included.

Shards that ask for themselves still can differ. The line in each shard's log
names what it read, and on the push to your mainline, step 2's fold fails the
build as unstable sharding and names both records.

## Choose how many shards

`variance shards` reads the same record and answers how many shards to start.
It charges each shard the time it spends before its first test, so it stops
adding shards when one more saves less than it costs, or when one slow file
decides how long every shard takes. `--setup` is what one shard spends before its first test: checkout, install and
build, from your own CI's timings. Without it the count weighs no setup, so it
adds shards until the slowest file or `--max` stops it, and the answer says so.
`variance shards` exits 0 on every input it can read and refuses only a
malformed value, such as `--setup 1m`, so a plan job fails only on a typo.
`--workers` is how many test files one
shard's runner runs at once.

```bash
variance shards --suite unit --setup 90 --workers 8
```

```text
2 shards, the last done 335.2 s in: 90.0 s of setup and up to 1629.5 s of tests each, about 245.2 s on 8 workers.
From 782 test files, 3259.1 s in all, recorded at 789bdbddee97.
More shards finish no sooner: packages/sense/src/test-selection/journey-trace.integration.test.ts alone takes 245.2 s.
```

The count is the one that makes the build cheapest in wait plus setup: every
shard is charged its setup, so a shard is added only when it shortens the wait
by more than it spends. Two things end the count:

- **One file takes longer than a shard's share.** No shard finishes before its
  slowest file, and a file is never split. The answer names that file, and its
  slowest case when the record has its cases. Here one file takes 245.2 s, so a
  third shard would finish no sooner.
- **Setup costs more than one more shard saves.** The answer says what the next
  shard would save and what it would cost. On a later change that ran 85 of the
  suite's files, the answer was one shard:

  ```text
  One more would finish 124.0 s in: 25.3 s sooner, for 90.0 s more of setup.
  ```

`--budget <seconds>` asks a different question: the fewest shards whose last one
finishes within that time, setup included. `--max <n>` caps the count. A budget
no longer than `--setup` is out of reach at any count, since every shard spends
its setup before its first test: the answer is the count that finishes soonest,
and its last line names the setup as the reason. A budget the slowest file
outlasts is out of reach too: the answer is again the count that finishes
soonest, and it names that file.

### Start only what the change needs

On a pull request, a wrapped configuration can skip the test files the change
cannot affect: set `VARIANCE_AUTHORITY_SINCE`, and the run removes the files
[`variance select`](../packages/sense/README.md#let-the-runner-skip-them)
leaves out before any starts. Set at all, even empty, it selects, and the change
is measured from the commit the record names. Each shard places only the files
the change selects.

A shard that selects needs the plan's reading of the change, which
`variance shards --since <ref> --hand <file>` writes and
`VARIANCE_AUTHORITY_READING` names in every shard. Without it, each shard would
read the change for itself, and two reads can differ: in a clone without trees,
one whose fetch fails declines and places every file while its siblings place
the selection, so a selected file could run in no shard while the build passes.
A sharded run with `VARIANCE_AUTHORITY_SINCE` set and no reading stops before its
first test, and its error names the variable to set and the command that writes
the reading.

`variance shards` takes these flags when it counts a selection:

- **`--since <ref>`** leaves out of the count the files the change lets the run
  skip, as the shards themselves leave them out. As for the shards, the change is
  measured from the commit the record names. For an ordinary reading, any ref
  turns it on. See the merge queue note below for a tested handoff.
- **`--collected <file>`** is the runner's own list of the suite's test files.
  The record holds only the files it has seen, so a test file the change adds
  is counted from the list, priced at the median, as the shards price it. List
  the suite alone: with several Vitest projects, pass `--project <name>` to
  `vitest list`, or every other suite's files are counted too.
- **`--hand <file>`** writes the reading `--since` made to that file. Hand the
  file to every shard in `VARIANCE_AUTHORITY_READING`, and each shard cuts its
  selection and its placement from it instead of reading the change from git
  again. A shard handed a file it cannot read stops, naming the file. Give
  every shard the record the plan read as well, with `carry hand` and
  `carry receive`: a shard that finds no record where the plan read one, or one
  where the plan read none, stops before any test, since it would split the
  files differently. Under Vitest, Jest and Playwright, a shard that runs
  several passes needs `carry receive` even when nothing is recorded yet:
  without it, a later pass finds the record the first one wrote, which the plan
  did not read, and stops. Made with
  `--at-distance 0-`, the reading also carries every hop: each shard starts
  its files by those distances, with no index to build and no git to read, and
  the shards of a pull request can run several passes.

In a [merge queue](selecting.md#a-pull-request-in-the-merge-queue), a shard
uses the planner's decision about what already ran. See “Hand a merge queue
selection to its shards” in the `variance-authority` skill.

With the list, a change that affects no test answers `0 shards`, and the build
starts none. Without it, only recorded files are counted, the answer says so,
and a change that skips every one of them still gets one shard, for whatever it
adds.

Keep both off the push to your mainline: that build runs the whole suite, so
its shards' records fold into the one the next build is placed by. Under Vitest
and Jest, a shard of a whole run records the files it ran and nothing else, and
so does a selected shard handed a record, by `carry receive` or `carry take
--as-base`: it selects from that record, lays none under its own run, and a
shard that runs no file leaves no record. A selected shard handed none records
over the record its checkout holds, as a run that is not sharded does, so its
record carries every row of that one and does not fold with another shard's:
it records for itself, not for the share. A handed shard that runs in more than
one pass, near tests first and the far ones after, selects and places every pass
from that same record, beneath what its earlier passes ran, and each pass lands
over the last, so the shard's one record holds what all of them ran. A later
pass runs only the files the record placed in its range: a test new since the
recording, and every file of a selection that declined to narrow, run in the
first pass alone, so no file runs twice or lands in two shards. Name the hops
of every pass the shard runs in `VARIANCE_AUTHORITY_PLACE_AT_DISTANCE`, such as
`0-` for a near and a far pass, and each pass places the files of all of them
as one and runs its own of that shard's part, so the passes together take the
one part the plan priced. Unset, each pass is placed alone, which is the part a
plan that priced that pass alone expects. A pull
request's handed shards then fold over the record they selected from, and a test file
or case no shard ran keeps the row it had. A shard killed before it lands
leaves no record and fails the build; the others' still fold. A Playwright
shard still lands over the record it read, so keep a pull request's Playwright
shards out of the share. Rstest takes no `--shard` placement from variance.

A pull request that [carries its last push](selecting.md#a-pull-requests-next-push)
hands that record to its shards too: after `carry receive`, each shard runs
`variance carry take <dir> --as-base` over the directory the plan's `take`
handed on. The plan's `take` re-based that record on any mainline published
since the push and wrote it back, and `--as-base` lays it where the received
read sits, so every shard selects from the bytes the plan counted, and its own
record still starts empty.

GitHub Actions can build a matrix from an earlier job's output, so the count is
decided per build. `--format json` gives a `matrix` of `k/n` strings, empty for
0:

```yaml
jobs:
  plan:
    runs-on: ubuntu-latest
    outputs:
      shards: ${{ steps.count.outputs.shards }}
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - run: npm ci
      - id: count
        run: |
          set -o pipefail
          npx --no-install variance index --fast-index
          npx --no-install variance carry hand "$RUNNER_TEMP/base"
          npx vitest list --filesOnly > "$RUNNER_TEMP/collected.txt"
          since=()
          if [ "$GITHUB_EVENT_NAME" = pull_request ]; then
            since=(--since origin/main --at-distance 0- --collected "$RUNNER_TEMP/collected.txt" --hand "$RUNNER_TEMP/reading/unit.json")
            mkdir -p "$RUNNER_TEMP/reading"
          fi
          shards=$(npx --no-install variance shards --suite unit --setup 90 --workers 8 "${since[@]}" --format json | jq -c .matrix)
          echo "shards=$shards" >> "$GITHUB_OUTPUT"
      - uses: actions/upload-artifact@v7
        with:
          name: variance-base
          path: ${{ runner.temp }}/base
          retention-days: 30
          if-no-files-found: error
      - uses: actions/upload-artifact@v7
        if: github.event_name == 'pull_request'
        with:
          name: variance-reading
          path: ${{ runner.temp }}/reading
          retention-days: 30
          if-no-files-found: error

  test:
    needs: plan
    if: needs.plan.outputs.shards != '[]'
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: ${{ fromJSON(needs.plan.outputs.shards) }}
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - run: npm ci
      - uses: actions/download-artifact@v8
        with:
          name: variance-base
          path: ${{ runner.temp }}/base
      - run: npx --no-install variance carry receive "$RUNNER_TEMP/base"
      - uses: actions/download-artifact@v8
        if: github.event_name == 'pull_request'
        with:
          name: variance-reading
          path: ${{ runner.temp }}/reading
      - run: |
          if [ "$GITHUB_EVENT_NAME" = pull_request ]; then
            export VARIANCE_AUTHORITY_SINCE=
            export VARIANCE_AUTHORITY_AT_DISTANCE=0-
            export VARIANCE_AUTHORITY_READING="$RUNNER_TEMP/reading/unit.json"
          fi
          npx vitest run --shard ${{ matrix.shard }}
```

`npx vitest list --filesOnly` writes one test file per line, which is what
`--collected` reads. The shard step takes your runner's command, as in
[a shard run again](#run-a-failed-shard-again), with a pull request's
Playwright shards kept out of the share as [above](#start-only-what-the-change-needs).
`VARIANCE_AUTHORITY_SINCE` is set only on a pull request, since setting it at
all selects. The record comes from the share, so the suite needs
`"carry": "share"`: with no record to read, imports select. `plan` hands every
shard its one read, as in [a shard run again](#run-a-failed-shard-again).
The planner builds the [source index](source-index.md) and hands every pull
request shard the reading with the distances it measured.
[`shards`: how many CI jobs a suite is worth](cli-reference.md#shards-how-many-ci-jobs-a-suite-is-worth)
lists every flag and the JSON.

## Every shard computes the same split

No shard tells another what to take. Each one computes the whole split from
three inputs and keeps its own part. A Playwright setup or teardown project is
the exception: Playwright runs it in every shard that keeps a test depending on
it.

- **The files**: what the runner collected, after the change's selection. Shards
  that check out the same commit collect the same files, and shards handed the
  [plan's reading](#start-only-what-the-change-needs) cut the same selection
  from it.
- **The times**: the record `carry hand` read. Shards of one build read the same
  one. Each shard's record names the record it read, and combining the shards'
  records fails the build when two of them name different ones, since a file
  may then have run in no shard. A JVM shard names the record it read
  `unknown`: Surefire or Gradle hands the agent the classes `variance select`
  chose, and the agent never sees which record that read. Combining checks no
  read of such a shard, and its output names the shard.
- **The number of shards**, from `--shard k/n`.

The same inputs give the same split on every machine. A file's time is what
running it cost, its environment, setup files and import before its first case
included, as the [execution record](execution-record.md) reads it: a file that
spends seconds importing weighs seconds, however quick its cases. Each file goes
in turn, longest first, to the shard with the least time so far; ties are broken by the
file's path, so nothing depends on the order a shard read its files in. With no
times, every file is priced the same, as
[when nothing is recorded](#when-nothing-is-recorded) shows. The runner's own
split never decides: it divides by count, and Playwright under `fullyParallel` divides by test, so one file's tests
would run in two shards.

A Playwright project that other projects name in `dependencies` or `teardown`
is not placed: Playwright runs it in every shard that keeps a test depending on
it, and a selected run does too, whether or not the change reached its files.
A shard that keeps no such test does not run it. `withTestSelection` records it
in each of those shards, so combining their records refuses it as a file two
shards ran, naming the file and both records.

Computing the whole split costs each shard less than a millisecond: 0.34 ms for
this repository's 782 files.

## What order a shard starts its files in

A shard runs several files at once, and its last file to start can leave one
worker busy while the others sit idle. So under Vitest, Jest and Playwright 1.62
or newer, `withTestSelection` also orders the files, from the same recorded
times. A run with no `--shard` is ordered too, and so is a `node:test` run
started by [`runNodeTest`](node-test.md):

1. A file that failed on the last run goes first, under Vitest and Jest, which
   remember it. Playwright and `node:test` report nothing about the last run.
2. A test file at most one import from the change goes next, so a test the
   change breaks fails early.
3. A test file two imports away goes after those.
4. Every other file follows.

Inside each of the last three groups the longest goes first, and a file the
record has no time for counts as the median of the others. The slow files far
from the change therefore start in the middle of the run, and the short ones
left for the end keep the workers finishing together. A sandboxed run that
selects from an agent-supplied patch starts previously failed files first
when the runner remembers them, then starts the rest longest first using
recorded durations.

The change is what differs from the commit the times were recorded at. Once a
run on your branch has recorded newer times, it is what differs from where the
branch left its mainline. When nothing differs from that commit, as on a
mainline build whose commit a merge queue already recorded, it is what that
commit brought over its first parent. The distance comes from
[the source index](source-index.md). In a sharded build, run
`variance index --fast-index` before `carry hand`, and the shards take the
distances with the times; a job that receives nothing runs it before its tests.
A shard whose commit or changed files are not the ones the distances were worked
out for reads its own index, or says it has none. An `import type` does not count, because a run loads nothing through
it, so a file can be nearer or further here than under `--at-distance`, which
follows the imports a recorded run took. A new file git does not track yet counts
as changed. Without an index, or when the clone does not hold that commit or the
parent it is compared with, as a shallow one may not, no distance is known and
the longest file goes first. `fetch-depth: 2` is enough for the parent.
Reading the distances took 86 to 113 ms for this repository's 1,722 test files on a busy
laptop.

In a model of this repository's last 60 merges, four shards of four workers
finish a unit test file one import from the change after 3 s on average, where
longest first finishes it after 75 s, and the slowest shard ends at 107 s either
way. A suite whose slowest file takes much of a shard pays for the early signal:
the integration suite's slowest shard ends at 135 s instead of 123 s.

The run prints the order it took once, on stderr, with the record the times came
from: `files start one import from the change first, then two, then the rest,
longest first in each, by the times recorded at <commit>`, or `files start
longest first, …`, ending with why: no file is within two imports, nothing
changed, or the distances could not be read, such as with no source index.

With no recorded times, the runner's own order stands, and the line says why.
The runner's order also stands, with no line, when your configuration names its
own sequencer, under `--shuffle`, in watch mode, and in Playwright's UI mode and
`--list`.

Vitest and Playwright order the files inside each project, and run the projects
in the order they already did, so a long file in a later project still starts
after the earlier projects' files. The tests in a file, and Playwright's setup and teardown
projects, stay where they were. Inside a project, Playwright starts together the
files that share worker options, so the order holds within each such set.
Rstest has no setting that orders files, so it keeps its own order.

An unsharded run reads only a record already on the machine, and downloads none
to order its files.

## Keep Jest's transforms between runs

A CI runner starts with an empty disk, so each Jest shard transforms every file
it loads again, on every run: on Jest's own suite, a restored cache cut a shard's time by 43%.
[`Variance-Authority/action/jest-cache`](https://github.com/Variance-Authority/action#restoring-jests-transform-cache-in-a-shard)
restores Jest's transform cache before the shard's tests, and saves it after
the week's first green run of that shard:

```yaml
- uses: Variance-Authority/action/jest-cache@v1
  with:
    suite: unit
    shard: ${{ matrix.shard }}/3
- run: npx jest --shard ${{ matrix.shard }}/3
```

Each shard keeps its own cache, keyed by the ISO week, so a new week starts from
an empty one. The path and the keys come from `variance carry restore --transform
jest --shard <k>/<n>`, as [what the next job reads](cli-reference.md#what-the-next-job-reads)
shows, for a workflow that writes its own cache step.

## When one shard still finishes last

The split is decided before any test runs, from times recorded earlier, and no
shard takes work from another. A shard finishes last for one of four reasons:

- **One file takes longer than an even share.** `variance shards` names it.
  Split it into smaller files.
- **The times are old.** A file that got slower since the record was published
  is still priced at what it took then. The shard's line names the commit the
  times belong to; a mainline that publishes on every push keeps them close.
- **The shard read no times.** Its line says `by file count`, and why;
  [when nothing is recorded](#when-nothing-is-recorded) covers that split.
- **The machine was slower or started later.** A runner that starts a minute
  late finishes a minute late. The split cannot know that.

## Split stories and routes the same way

`variance run` checks the stories of a Storybook, or the routes of an app, in a
browser ([your first run](start.md) sets one up). `variance run --shard k/n`
places them by the same rule: each
story file, and each route with all its widths, goes to one job, by the time it
took on the mainline's last run. A last job merges the shards' reports, fails
any story no shard observed, and publishes the times the next build splits by.
With [`Variance-Authority/action`](https://github.com/Variance-Authority/action)
that is the matrix job and one merge step:

```yaml
jobs:
  shard:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1/3, 2/3, 3/3]
    steps:
      # check out, install and build the Storybook
      - id: variance
        uses: Variance-Authority/action@v1
        with:
          shard: ${{ matrix.shard }}
          comment: 'false'
      - if: always()
        uses: actions/upload-artifact@v7
        with:
          name: variance-shard-${{ strategy.job-index }}
          include-hidden-files: true
          path: |
            ${{ steps.variance.outputs.report }}
            .variance/report.suite-part.json
            ${{ steps.variance.outputs.images }}
  merge:
    needs: shard
    if: ${{ always() }}
    runs-on: ubuntu-latest
    permissions:
      contents: write
      pull-requests: write
    steps:
      # check out and install
      - uses: actions/download-artifact@v8
        with:
          pattern: variance-shard-*
          path: shards
      - uses: Variance-Authority/action@v1
        with:
          reports: shards/*/report.json
          github-token: ${{ secrets.GITHUB_TOKEN }}
```

The count is written once, in the matrix: every report names its shard as
`k/n`, and the merge step exits 2, naming which, when a shard is missing or the
shards were cut two ways. `if: always()` is what lets the suite be judged when a
shard found a change and failed its own job. The publish needs
`contents: write`, and the merge job's install runs a pull request's own code
with it; a pull request from a fork gets a read-only token.
[A sharded build](sharing.md#a-sharded-build) covers what the publish writes, and
[Sharding: `report` takes more than one file](cli-reference.md#sharding-report-takes-more-than-one-file)
covers the merge itself.
