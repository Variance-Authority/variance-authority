# What a skipped test promises

[Variance Authority](README.md) leaves a test file out of a run when the record
of its last run shows it ran none of the code you changed. Where there is no
record of a test file, it is left out when it imports no changed file. When the
record cannot answer for the whole suite, the first line of output names why,
and imports decide for every test file, in CI and on a laptop alike. A record
that is there but cannot be read stops the command. A changed file that no
import connects to a test runs no test, and the output names it, so you can
declare which test reads it. The whole-suite run on your main branch is where a
test a skip hid fails.

To see what it would have done on your own pull requests before it skips
anything, go to [try it before it skips anything](#try-it-before-it-skips-anything).

## One edit and its answer

Two test files import `src/subject.ts`. `test/first.test.ts` calls `first`, and
`test/second.test.ts` calls `second`. After an edit inside `first`, the selector
uses the recorded run to decide which test file can be skipped.

```console
$ yarn variance select --suite unit --format json > selection.json
skipping 1 of 2 test files recorded whole: none covered a changed line; a test file this record does not hold runs when it imports a changed file.
…
read src/subject.ts: bodies — the changed regions are charged, not the whole module
```

In `selection.json`, `selected` lists `test/first.test.ts` with the region of
`first` that its last run executed. `skip` lists `test/second.test.ts` because
its last run never entered that region.

That is the whole contract. The rest of this page is about what happens when
the record cannot answer that cleanly, and what it cannot see at all.

## What a skip promises

The answer is a skip list, never a run list. A test file the record holds is on
it only when both of these are true:

- the record holds the file's last run **whole**: it ran to the end without
  failing;
- no region that run executed is a region your diff changed, read at the
  [precision](selecting.md#how-precisely-a-suite-selects) the suite declares.

Two kinds of test file have no whole run to read:

- **A test file the record holds but not whole.** A file whose last run failed
  or stopped is listed in `incomplete` in the JSON answer and always runs.
- **A test file the record does not hold.** A new test runs when it is itself
  changed or imports a changed file, directly or through other files, by the
  [source index](source-index.md). Otherwise, if the index holds it and its name
  is a test's, it is on the skip list, and stderr counts it.

"Changed" means `git diff` from the record's own commit to your working tree,
untracked files included. The diff starts where the record was written, so
it also holds what landed on your mainline between that run and your merge
base. A test that only those commits reach is
[left to the mainline](sharing.md#a-suite-your-checkout-has-not-recorded), whose
own run has it, and the output counts it. In a
[stack](selecting.md#stacked-pull-requests), the tests that only the pull requests
below reach are left to them. A test runs when the record or the imports of
the code as it stands now lead it to your change. Two cases are missed. In one, a commit
below yours changes only a value, such as a flag, and so sends a test into code
you edited, through a call that was already there. In the other, a
commit below yours adds a call on an object it was handed, and your edit is to
that object's method in a file the caller does not import. The base branch's own run
has that commit without your edit, so the test first meets both when the record
is next taken on the mainline.

Precision decides what "a region your diff changed" means. At the default,
`region-use`, a changed function body charges the tests that ran that body; a
changed value charges the tests that ran code reading it; a change to what a
module does when it loads charges every test that loaded it. Each precision step
runs every test a finer one runs, so a suite you do not trust that far declares
a coarser step and pays for it in run time.

Each changed file gets one `read` line on stderr, with one of these verdicts:

| Verdict | What it charges |
|---|---|
| `none` | nothing: ` — the runtime text is equal` |
| `bodies` | ` — the changed regions are charged, not the whole module` |
| `values` | ` — the readers of the changed values and the changed regions are charged` |
| `load` | ` — every test that loaded it is charged` |
| `unread (<reason>)` | depends on the reason; see the next two sections |

Stdout carries skip data and nothing else. The explanation is on stderr, or in
the same JSON document under `--format json`.

## Every doubt about the record is named first

Each part of a change is answered by itself, and a test file runs when any part
selects it. A part nothing can answer for is named, and changes no other part's
answer. When there is no record to ask, or no diff from its commit, the first line
on stderr names the doubt, and the test files that import a changed file run:
`<why>, so imports chose: …`. [Before the first recorded
run](#before-the-first-recorded-run) shows that answer. It is the same at a gate
and in an edit loop.

Only a change to what `before` reaches runs every test file for the whole diff:
a file named in `before` or under a directory named there, a file or an installed
package it imports (`import type` aside) or names in `/// <depends>`, directly or
through others, or a `package.json` that could change how one of them loads. A
package counts as changed when the lockfile resolves it differently. The first
line then reads `skipping nothing: <why>.`, or `variance-authority: declined: <why>` through a
runner's seam.

In short: for each test and each part of a change, where the record cannot
answer, imports do; where an older record can
still answer, it does, and more tests are charged rather than
fewer. [What each doubt prints](#what-each-doubt-prints) lists every message
with what runs for it.

When the lockfile comparison finds a package version changed, the current
source graph identifies its importers. Those files are read as changed whole,
and a note names the packages and the files. See
[what a bumped package reaches](changes-before-and-beyond.md#what-a-bumped-package-reaches).
If the source index could not be refreshed after an install change, that change
cannot be traced to its importers. It selects no test and is named, and the other
changes select what they would without it. For any other change, the
selection is the one it makes with the index as it stands, so a test behind an
import the index lacks can be skipped.

These doubts stop the command, because an answer would look like a clean one:

- a record that exists but cannot be reached: `A reader that treated this as "nothing recorded" would pass over a record it holds and look exactly like a clean answer.`;
- a record that names no commit, with no `--since` to name one: `a selection measured from a guess would skip test files for lines nobody changed.`;
- a file of runs kept beside the journal that cannot be read, when no `--diff` is handed in: `a selection that guessed would skip tests that should run.`;
- a `--since` git cannot read, or no diff from any base. The message says what to do: check that the ref exists, and in a shallow clone fetch it. In CI, a checkout
  with no merge base with the mainline is refused this way; [fetch every
  commit](selecting.md#what-a-ci-checkout-needs), or name the base with `--since`.

When a suite declares nothing in `before`, every run says so:

```text
the suite unit declares nothing before reach, so a change to its runner config or the setup it loads is read like any other file; name them in `before` in variance.config.json to run the whole suite when they change.
```

Read that line as a to-do. Until your runner configuration and global setup are
in `before`, a change to them is judged like any other file, and a file no test
imports keeps no test in the run.
[How a change before reach is declared](changes-before-and-beyond.md#how-a-change-before-reach-is-declared)
shows the declaration.

## Before the first recorded run

You do not need a record to start. With none, `variance select` and a runner's
seam select by the [source index](source-index.md), which they build if it is
missing. The same answer is given for
the first seven doubts in [the list of messages](#what-each-doubt-prints), and for
a suite whose [precision](selecting.md#how-precisely-a-suite-selects) is `file`:

```text
no execution journal at <path>, so imports chose: the test files that import the changed files, by the source index, 3 of 4 test files
1 test file is left, and keeps its stand: src/checkout/cart.test.ts
```

- **The tests that import a changed file run**, directly or through other files,
  and so does a test file that is itself changed. The others are on the skip list
  and named on stderr; `--format json` lists them under `fell.left`. A left test
  file is still compared from the commit it last ran at, if it ever ran.
- **A package the lockfile moved** counts the files that import it as changed.
  A lockfile that cannot be compared selects no test and is named.
- **A file the index does not hold selects no test**, and stderr names it. A
  fixture read with `fs`, or prose, is such a file. Declare a file
  your tests read without importing it with `/// <depends path="…" />` in the
  module that reads it, and a change to it then runs the tests that load that
  module. To run the whole suite when the lockfile changes, list the lockfile in
  `before`.
- **A change to what `before` reaches still runs the whole suite**: the
  declaration asks for it. Under `VARIANCE_AUTHORITY_BUDGET=<seconds>`, the ceiling of recorded
  test time an edit loop sets, that run is cut to the test files the diff edited:
  those the record times, shortest first, as many as fit, and a new one it does
  not time yet, which runs outside the ceiling. The rest of the suite is left for
  CI, and the first note says why.

The change is the diff from `--since`, else from `HEAD`'s merge base with the
mainline, else from `HEAD`. When nothing changed, no test file is selected, and
stderr says so.

A narrowed run is not the first record of a suite. That comes from a run that
asks for no selection, which runs every test file. A test that depends on the
change without importing it fails in that run, when it is [the whole run on
main](#the-whole-run-on-main-catches-what-a-skip-hid).

## A file nothing connects to a test keeps none, and is named

A changed file can have no row in the record: no test executed it as code. The
selection then asks the file graph which measured files import it, and charges
the tests that loaded those, with the verdict `unread (…) — every test that
loaded its nearest measured importers is charged`. A stylesheet or an image a
component imports is answered this way.

When neither the record nor the file graph connects the file to any test, the
file keeps no test in the run. This is deliberate: a README, a changeset or a
design note would otherwise run your whole suite on every edit. The run names
the files that are outside the file graph. It does
[not yet name the others](https://github.com/Variance-Authority/variance-authority/issues/2973):

```text
the journal records nothing about 5 changed files, so they keep no test in the run; a file read without importing it is named by a `/// <depends>` in the module that reads it.
read .changeset/mainline-owned-tests.md: unread (the record and the file graph hold nothing about it) — it keeps no test in the run
```

If a test does depend on that file — a fixture it reads with `fs`, a schema it
loads by path — declare the dependency:

- in the module that reads it, `/// <depends path="…" />`: a change to the file,
  or to any module it loads, runs the tests that load that module;
- in `before`, when every test in the suite rests on it;
- on the seam, its `preconditions` option, when every test of the run rests on
  it, such as compiler settings: from the next recording on, a change to the
  file runs every test.

A suite with `"relations": false` follows a `/// <depends>` to the tests that ran the
module holding it, and no further. If no test ran that module, name the file in
`before`. A change to a file the suite's `ignore` matches still selects tests through
its declaration, but not through `before`: take the file out of `ignore` first.

Two settings narrow on purpose, and print a line when they do:

| Setting | What the output says |
|---|---|
| `relations: false`: the suite asks the file graph for nothing but a `/// <depends>` | `the suite declines relations, so N changed files its record did not measure keep no test in the run; a file the suite rests on is declared in its \`before\`` |
| `ignore` globs | `the suite ignores N changed files by its \`ignore\`, so only a \`/// <depends>\` on one runs a test for them, or a \`preconditions\` entry, which runs every test of its run` |

In the JSON answer these files are under `unread`, `declined` and `ignored`. A
file is listed as declined even when a `/// <depends>` on it selected tests.

## What no record shows

A record shows what ran. A few ways a test can depend on a change leave no
trace a record or a file graph can read, and there a skip can be wrong. The
common ones are an import computed at run time, a file read without importing
it, and a program a test starts. The output warns you about three of them: a
load the file graph does not list, a changed file nothing connects to a test,
and a test whose run did not record what it ran over. The rest pass in silence,
and only the whole run on your main branch finds them.

- **A load the file graph does not list.** A test reached a changed module
  through a path the graph has no edge for: a computed `import()`, a plugin
  loaded by name, a module a runner config injects, an `import.meta.glob` whose
  pattern does not start with `./` or `../`, or one of its files in a directory
  the scan excludes, such as `dist/`. The record saw the module
  run, but the change travels by use, and the use is not on the graph. Such a
  test is printed by name and not selected:

  ```text
  unseen <test>: loaded <file> by an import the file graph does not list; named, not selected
  ```

  The missing edge is the thing to fix: make the import static, write the glob
  relative to its module, or declare the file. A file added under a glob the
  graph does not follow was never loaded, so its test is skipped and not
  printed.
- **A read the code does not import.** A fixture, an environment variable, a
  network response, a file a tool writes and a test reads. Declared, it selects;
  undeclared, it is an unread file and keeps no test.
- **Another process a test starts.** The record may name the program, but not
  what it loads, and selection does not read that name: a change that only the
  started program loads skips the test. Name the program: a
  [`/// <depends path="…" />`](selecting.md#where-sourcedirs-starts-the-answer)
  line in the module that starts it runs the tests that load that module, and an
  entry in [`before`](changes-before-and-beyond.md#how-a-change-before-reach-is-declared)
  runs the whole suite. Either one follows the program's written imports only:
  name each file it reads, or loads by a path built at run time, the same way.
  A command you run as a check of its own can be a
  [`variance job`](file-tracer.md) suite, which is recorded and asked about by
  itself.
- **A change inside a git submodule.** The diff shows a submodule as one
  `Subproject commit` line, so no test that entered a file inside it is
  charged.
- **An edit you undid, where the record does not say what a test ran over.** A
  run records every file that differed from the commit it ran at, so a test that
  ran over an edit is selected once the edit is gone, in a test file, a setup
  file or a JSON file the code imports too. A run outside a git checkout records
  none of this, and neither did a run before the record kept it. `variance
  select` names those test files in a note until they run again, so you can run
  them yourself. Five edits get no note:
  - A file you edited before the run and put back while it ran.
  - A new file you removed after the run, when the run did not measure it: a
    JSON file or a test helper a test imported, or a file it read by path. The
    record cannot tell it from a report the run wrote.
  - A file's mode, such as its executable bit, changed before the run and put
    back after it. The record keeps a file's text, not its mode.
  - An edit you undid in a file that no test imports and no run measured, such
    as a fixture read by path. Any change to such a file is
    [a read the code does not import](#what-no-record-shows).
  - A file git does not list: one your ignore rules match, or one inside another
    repository nested in this one.
- **A branch no run has taken.** A changed line no test executed charges no
  test. That is correct for selection — no test exercised it — and it is a
  coverage gap, which [the record also shows](selecting.md#a-branch-no-run-has-taken).
- **A result a cache returned.** A memoized function the cache answered runs
  nothing, so a change to it selects only the case that ran it:
  [a result a cache returned](selecting.md#a-result-a-cache-returned).
- **A value another test file evaluated.** Under a module graph shared across
  test files, a file that reads what an earlier file's evaluation left runs
  nothing in the module:
  [a record needs a module graph per test file](selecting.md#a-record-needs-a-module-graph-per-test-file).
- **A preflight a page's request caused.** Before some requests to another port,
  the browser asks the service with an `OPTIONS` request of its own, which
  carries no cookie and which Playwright does not announce. Lines that only this
  request runs are charged to no test. Cover them in a test that calls the
  handler itself.
- **A request with no cookies that Playwright does not announce.** It announces
  neither a `fetch` with `keepalive` that a page sends as it unloads, in
  Chromium, nor what a `SharedWorker` asks for. When one of these leaves its
  cookies behind, the lines it ran are charged to no test. Send it with
  `credentials: 'include'`, and not while the test calls `storageState()` or
  `cookies()`, which take the journey off. The page's other requests are different: when one
  leaves for the host of the `baseURL` without its cookies, or nobody can say
  whether it did, the spec runs every time, one that asks for `events` included,
  and the run prints the request.
- **A service reached by another host.** The journey is sent to the host of the
  `baseURL`, or of `origin` where that is set, on any port. A page on `localhost` that asks `127.0.0.1` or
  `api.example.test` for something carries none there, and the lines the service
  ran for it may be charged to no test, though
  [`heads`](../packages/playwright-test/README.md) names the service. Ask for it
  by the host the `baseURL` has, or cover those lines in a test that calls them.
- **Work another test started.** One test makes a service start a job, and a
  test in another file, in the same Playwright worker or not, or in another
  worker waits for its result. The record charges the job to the test that
  started it, or to none when that test's worker ended before the job, so a
  change to the job's code can skip the test that waits. Start the job in the
  test that waits for it. The job is not recorded either when what waits for it
  is the teardown of a worker fixture set up before `varianceFixtures`: add that
  fixture after them. Both reach a spec that names only `page`: when its page
  reports nothing itself, it runs every time without
  [`heads`](../packages/playwright-test/README.md), and can be skipped with them.

## The whole run on main catches what a skip hid

The record your branches read is the one your main branch publishes, from a run
of the whole suite; [sharing](sharing.md) describes how that run is published
and how a checkout finds it. A published record has to show that every test
file the runner collects ran, so that run skips nothing. Any
test that a narrowed run on a branch hid fails there, on the next push to main,
against the same change.

So a miss costs a late failure, not a silent one: the failing test names the
file, and the fix is the declaration or the change to the test that the
earlier sections name. The narrowed
runs on your branches buy time; the whole run on main is the backstop for the
short list above, and for what imports left out when the record could not
answer. Such misses are real, and measured on this repository: one
narrowing that read less than the record holds dropped 3 of 2,000 tests a run of
everything kept, and killing mutants found five selection defects, each of
which returned a smaller answer with nothing in it looking wrong.

This needs a run on your main branch that asks for no selection. A project
without one has nothing that catches a miss, and nothing that writes a complete
record.

## Some of the safeguards are model-checked

Some mistakes in a selector look like success: a test that should have run is
skipped, and the run is green. So some of the rules for when a skip is allowed are
also written as models in
[TLA+](https://lamport.azurewebsites.net/tla/tla.html), a language for describing
a system's states precisely enough for a program to visit all of them. For
selection, the models cover these decisions:

- **Which evidence answers for a test.** A test with an incomplete recording must
  run. A test with no recording must run when it imports the change. A doubt must
  not run a test that nothing connects to the change.
- **Which text a test is compared from.** A test is compared from the files as
  they were at the nearest recorded commit. A pass over edits you had not
  committed takes the test away while everything that pass rested on is
  unchanged. When a pull request gets another push, or the main branch moves, a test whose code changed since it last ran must run.

On every pull request to Variance Authority, CI does three things:

1. It checks each model in every state the model can reach.
2. It checks deliberately wrong versions of the rules, such as one that leaves
   out a test with no recording though it imports the change, and requires each
   one to break a property. A model that accepts a wrong rule fails the check.
3. It replays cases from the models against the real code. For selection after
   a package update, that means real git checkouts, a real test run, and a
   comparison of what was selected with what the model expects.

Other models cover reusing records in a merge queue, joining the records of a
sharded run, and keeping a visual approval. [Our promises](promises.md) lists
the promises behind them, each with a model that checks it.

This is not a proof of the whole product. Each model is small and covers one
decision. No model covers the step that matches your changed lines to the
regions each test ran, a change to a file listed in `before`, or a diff that git
cannot produce. The models also assume the record is right about what
ran, so the dependencies listed in [what no record shows](#what-no-record-shows)
are outside them.

## How sure you can be of one run

You do not have to take a selection on trust. Each run says what it read:

- the first stderr line says how many test files were skipped out of how many
  the record holds whole, that imports chose and why, or why nothing was skipped;
- one `read` line per changed file says how it was read, and an `unread` line
  says why it could not be;
- every `unseen` line is a test the graph could not connect to its load;
- under `--format json`, `selected` lists each test that runs with the regions
  that put it there, and `incomplete`, `unread`, `declined`, `ignored` and
  `stale` list the rest.

Read the output of your next run with three questions:

1. Does the first line say `so imports chose` or `skipping nothing:`? Then the
   reason is the thing to fix, or to accept.
2. Is any changed file `unread` with `the record and the file graph hold
   nothing about it`, and does a test read it? Then declare it.
3. Is any test `unseen`? Then its load is invisible to selection until the
   import is static or the file is declared.

A run with none of these left is as sure as its record: every skipped test ran
before and did not touch what you changed.

## Try it before it skips anything

You can watch selection on your own pull requests before it leaves out a single
test file. In a trial, every pull request still runs the whole suite. Beside what
failed, each run keeps the test files selection would have run, and after two
weeks one command compares them. The cost is the whole run you already pay and
what recording adds to it: [6.5% on a suite of about three minutes](selecting.md#what-recording-costs-while-the-suite-runs).

The [review action](review-coverage.md#add-the-job) runs the trial, in the
workflow that page sets up. Its `test` input is your test command, so the step
takes the place of the one that runs your tests now; keep both and you pay for
the suite twice. There, a plain test command skips tests on pull requests from the
start, so put `variance trial run` in front of it:

```yaml
- uses: Variance-Authority/action/review@v1
  with:
    suite: unit
    test: npx --no-install variance trial run --suite unit -- npx jest
```

`variance trial run` works out what selection would choose, then runs your command
with selection off, and the step passes or fails as your command does. When
`test` holds several commands, put it in front of the one that runs the tests.

Run the whole suite in one job while the trial lasts. Shards of one suite keep
their runs under one name, so only one shard's run reaches the report, and a
failure in another is lost.

Leave out any option that stops the run at its first failure, such as `--bail`:
a skipped file that never finished can show no miss.

Unset `VARIANCE_AUTHORITY_GRAIN`, `VARIANCE_AUTHORITY_AT_DISTANCE` and
`VARIANCE_AUTHORITY_BUDGET` in the job as well. Each runs less than the test files
selection chooses, and the trial counts whole files, so with one of them set the
run says so and is not counted.

Let the workflow run on your main branch once before you count: selection compares
a pull request with the recording that run leaves. Until there is one, imports
choose the tests, and the report counts those pull requests as having fallen back.

The review on each pull request gains one line, and nothing else your team sees
changes:

```text
Selection trial: selection would have run 14 of 212 test files, 9.4 s of 171.2 s. All 212 ran.
```

Then read the trial from a checkout that has [the command line](start-cli.md), with the
[GitHub CLI](https://cli.github.com/) signed in:

```bash
variance trial report --suite unit
```

It downloads what each pull request kept, runs no test, and says:

- the share of the test files that ran and of the test time selection would have skipped;
- how many pull requests [fell back](#what-each-doubt-prints) to the whole suite
  or to the tests that import the change, and why;
- every test file that failed, and whether selection would have run it. One it
  would have skipped is a **miss**, named with its pull request and its tests:
  `Missed: #412 test/cart.test.ts: adds an item (status change)`;
- the share of failing pull requests with a miss, and how high the real share
  can still be at 95% confidence.

When the bound is low enough for you, remove `variance trial run` and its `--`
from the test command: pull requests then run only what selection chooses, and the
whole run on your main branch catches what they miss.
[The reference](cli-reference.md#trial-what-selection-would-have-skipped) covers
other windows and how each run is counted.

What this path cannot tell you:

- **Zero misses is not proof.** Most pull requests fail nothing, and only a
  failing one can show a miss. With no misses in 30 failing pull requests, the
  rate could still be as high as one in ten at 95% confidence; 300 bring that
  bound to one in a hundred. Report a miss count with the number it was counted
  over, never alone.
- **It reads whole test files.** Selection names files; whether a failing case
  inside a selected file was one the edit reached is a question for
  [`variance covering`](agent-code-review.md), one change at a time.
- **It cannot tell whether the pull request caused a failure.** A test that fails
  at random, or already fails on your main branch, counts as a miss when it is in
  a skipped file, so open each miss before you judge by it.
- **Later pushes start from a fresher record.** In a trial, the first push records
  the whole suite, and the second selects against that. With selection on, the
  skipped test files keep the record of the main branch's run, so the first push of
  a pull request is the closest to real use.

### Without the review action

Where the review action does not run, as on another CI, keep running the whole
suite, ask `variance select` what it would have run for the same change, and
compare the answer with the test files that failed. It answers one change, so
saving each answer and counting over a window is yours to do.

Ask first, then run. A run that records lays its own record over the checkout
([each run moves the starting point](test-an-edit.md#each-run-moves-the-starting-point)),
and an answer asked afterwards reads that record, not the mainline's it would
have skipped against. A fresh CI checkout has no record of its own; with the
suite set to share, `variance select` reads the one your mainline
[published](sharing.md#a-suite-your-checkout-has-not-recorded), so nothing needs
restoring by hand:

```bash
variance select --suite unit --format json > "${TMPDIR:-/tmp}/selection.json" || rm -f "${TMPDIR:-/tmp}/selection.json"
# then your whole suite, as it runs today, with your runner's report of failed files
```

Write the answer outside the checkout, as above: a file inside it is read as part
of the change. Selection can refuse, for instance when a record exists and cannot
be read; the `|| rm -f` keeps the whole suite running and leaves that pull
request out of the comparison. The checkout needs the history the record is
found by, as [what a CI checkout needs](selecting.md#what-a-ci-checkout-needs)
says.

Then read the two together, for each test file that failed in the whole run.
**A failed file in `skip` is a miss**: selection would have left it out, so keep
the pull request, the file and the diff that did it. A failed file anywhere else
in the answer, or in none of it, is one selection would have run. When `widened`
is set, everything runs, for the reason it holds: the first line on stderr reads
`skipping nothing: <why>.`, `skip` is empty, and nothing can be a miss.

The first line tells three answers apart. `<why>, so imports chose: …` means the
record could not answer, and [every doubt](#every-doubt-about-the-record-is-named-first)
is named there; `--format json` then carries `fell`. `skipping nothing: <why>.`
means something `before` reaches changed, or that the record cannot answer for a
[`variance job`](file-tracer.md). `skipping N of M test files recorded
whole: none covered a changed line` means the record answered. Count how often
each appears: a team whose pull requests mostly change what `before` reaches
would save little, however few misses it sees.

## What each doubt prints

Look a message up here when a run prints it.

The output calls the file the record is kept in the *journal*. Each line range in
it was cut from a module's text at the journal's commit, so a range is checked
against that text before it is compared with your diff.

| Doubt | What runs | What the output says |
|---|---|---|
| No record of the suite: not this checkout's, not the mainline's | the test files that import a changed file | `no execution journal at <path>, so imports chose: …` |
| Every recorded run was over uncommitted files, or git could not tell | the test files that import a changed file, and those whose last run failed | `every run recorded at <path> was over uncommitted files, or git could not tell, and a record counts from its first run at a commit, so imports chose: …` |
| The record holds no coverage | the test files that import a changed file | `the record at <path> holds no coverage, so imports chose: …` |
| The record holds no test file whole | every test file it holds, and those it does not hold that import a changed file | `no test file is recorded whole, so the record skips none; a test file this record does not hold runs when it imports a changed file` |
| git cannot produce the diff from the record's commit | the test files that import a changed file, by the diff from another base | `cannot read what changed since <ref>, so imports chose: …` |
| git cannot read one file or folder of the working state | what the rest of the change selects; the path git could not read selects none | `git could not read part of the working state, which selects no test file: <what git said>` |
| git cannot write the working state as a tree at all | the test files that import a changed file | `git could not write the working state as a tree to read what changed since <commit>: <what git said>, so imports chose: …` |
| The install cannot be compared | what the rest of the change selects; the install itself selects none | the reason the comparison could not be made, then `, so no test was selected for it` |
| The install is compared, but only an older source index is there to trace it | what the rest of the change selects, and the test files that reach the moved packages by the older index | the reason the index could not be updated, then `, so only the tests the older index reaches were selected for it` |
| The [source index](source-index.md) could not be updated | the selection the index makes as it stands, with every test that loaded a file whose change adds or drops an import; a changed file that neither the index nor the record holds selects none | `the source index at <path> could not be updated to the checkout: <reason>`, then the changed files nothing could place |
| The diff moves what `before` reaches | every test file | `` the suite <name> rests on <files> before any test imports it, through its `before` entry `<entry>`, and this diff moves it `` / `what a suite rests on runs before every test in it, so every test file runs` |
| The diff from the commit some test files last ran at moves what `before` reaches | those test files | `` the suite <name> rests on <files> before any test imports it, through its `before` entry `<entry>`, and the diff from <commit> moves it, so the N test files that last ran there run `` |
| The diff from the journal's commit moves what `before` reaches, while some test files last ran elsewhere | the test files read from the journal's commit | the `before` sentence, then `, so every test file read from the journal's commit <commit> runs` |
| The install's reach is unknown for the commit where some test files last ran | those of them the rest of the change selects, and those an older index traces to the moved packages | `N test files last ran at <commit>, and <the reason>`, then the ending of the install row above that applies |
| A changed module was recorded from a text nobody kept | every test that ran any region of it | `N changed modules were recorded from a text the journal's own commit does not hold, so every region of them was charged rather than read` |
| The record names no commit, and `--since` names the base | every test that ran a changed module | `the journal names no commit, so none of its line ranges could be checked against the text they were cut from; every changed module with a row was charged whole` |
| Some test files last ran at an earlier commit | those files are charged what changed from their commit to the tree | `N test files last ran at <commit>, before the journal's commit <commit>, so they are charged what changed from <commit> to the tree, read in the journal's lines` |
| git cannot write the diff from an earlier commit to the tree | those of them that import a file this checkout changed since the mainline's merge base | `git could not write the diff from <commit>, where N test files last ran, to the tree, so imports chose which of them run, by what this checkout changed` |

## Where to go next

- [Test an edit](test-an-edit.md): wire the seam into Vitest, Jest or
  Playwright.
- [Running less of the suite](selecting.md): precision steps, and what each one
  reads.
- [Changes before and beyond](changes-before-and-beyond.md): declare what every
  test rests on, and how a package bump is read.
- [Coverage-based test selection](coverage-test-selection.md): how this
  approach compares with other selectors.
- [The execution record](execution-record.md): what a record holds and how it
  is read.
