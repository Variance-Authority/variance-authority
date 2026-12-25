# What a skipped test promises

[Variance Authority](README.md) leaves a test file out of a run only when the
record of its last run shows it ran none of the code you changed. When the
record cannot answer — there is none, it holds nothing whole, or git cannot
compare the install — the first line of output names why. In CI, `variance
select` then runs every test file; in `yarn test:loop` or `variance select
--local` it runs only the tests that import a changed file. A record that is
there but cannot be read stops the command. A changed file that no import
connects to a test runs no test, and is named so you can add a `/// <depends>`
for it. The whole-suite run on your main branch is where a test a skip hid
fails.
To see what it would have done on your own pull requests before it skips
anything, go to [try it before it skips anything](#try-it-before-it-skips-anything).

## One edit and its answer

Here is one edit, in this repository, and the answer `variance select` gives
for it. The edit changes one line inside `unreadNotes` in
`packages/cli/src/commands/select-notes.ts`:

```console
$ yarn variance select --suite unit --format json > selection.json
skipping 902 of 910 test files recorded whole: none covered a changed line; every other test file runs.
…
read packages/cli/src/commands/select-notes.ts: bodies — the changed regions are charged, not the whole module
```

The `…` stands for notes about where this checkout's record came from; the
sections below say what each kind means. In `selection.json`,
`packages/cli/src/commands/select.test.ts` is under `selected`, and its reason
is the region of `unreadNotes` at lines 18–22 that its last run executed.
`packages/cli/src/commands/select-before.test.ts` imports the same package and
is under `skip`: its last run never entered that function.

That is the whole contract. The rest of this page is about what happens when
the record cannot answer that cleanly, and what it cannot see at all.

## What a skip promises

The answer is a skip list, never a run list. A test file is on it only when
both of these hold:

- the record holds the file's last run **whole**: it ran to the end without
  failing;
- no region that run executed is a region your diff changed, read at the
  [precision](selecting.md#how-precisely-a-suite-selects) the suite declares.

Everything else runs. Two kinds of test file never reach the skip list, so they
always run:

- **A test file the record never saw.** A new test runs until a run records it.
  In a runner's count it is one of the selected, because it runs.
- **A test file the record holds but not whole.** A file whose last run failed
  or stopped is listed in `incomplete` in the JSON answer and runs.

"Changed" means `git diff` from the record's own commit to your working tree,
untracked files included. The diff starts where the record was written, so
everything that landed between that run and your checkout counts as your
change. A record from an older commit costs you a wider run, not a riskier one.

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

When the record cannot answer for the whole diff, the first line on stderr names
the doubt. What runs then depends on where you asked. At a gate — `variance
select` without `--local`, or a runner's seam with `VARIANCE_AUTHORITY_SINCE`
set and nothing else, as [testing an edit](test-an-edit.md) sets it up — the
answer skips nothing: the first line reads `skipping nothing: <why>.`, or
`variance-authority: declined: <why>` through the seam, and every test file
runs. On a laptop's edit loop, [`--local`](#ask-for-a-local-answer-with---local)
runs only the tests that import a changed file, and the table's "What runs"
column is the gate's.

The output calls the file the record is kept in the *journal*. Each line range in
it was cut from a module's text at the journal's commit, so a range is checked
against that text before it is compared with your diff.

| Doubt | What runs | What the output says |
|---|---|---|
| No record of the suite: not this checkout's, not the mainline's | every test file | `no execution journal at <path>` / `nothing to narrow by, so every test file runs` |
| The record holds no coverage | every test file | `the record at <path> holds no coverage` / `the run that wrote it instrumented no module, so every test file runs` |
| The record holds no test file whole | every test file | `the journal holds no whole observation of any test file` / `nothing recorded whole, so every test file runs` |
| git cannot produce the diff | every test file | `cannot read what changed since <ref>` / `no diff, so every test file runs` |
| git cannot write the working state as a tree | every test file | `git could not write the working state as a tree to read what changed since <commit>: <what git said>` / `no diff, so every test file runs` |
| The install cannot be compared or a current graph is unavailable to trace its changes | every test file when the doubt applies to the whole suite | the reason the comparison or trace could not be made, then `the reach of the change is unknown, so every test file runs` |
| The [source index](source-index.md) could not be updated, the record holds no measurement of a changed file, and no test declares it | every test file, or those that last ran at the commits whose diff holds it | `the source index at <path> could not be updated to the checkout: <reason>`, then `and the record holds no measurement of <file>` / `the reach of the change is unknown, so every test file runs` |
| The diff moves a file the suite declares in `before` | every test file | `` the suite <name> rests on <files> before any test imports it, through its `before` entry `<entry>`, and this diff moves it `` / `what a suite rests on runs before every test in it, so every test file runs` |
| The diff from the commit some test files last ran at moves a file the suite declares in `before` | those test files | `` the suite <name> rests on <files> before any test imports it, through its `before` entry `<entry>`, and the diff from <commit> moves it, so the N test files that last ran there run `` |
| The diff from the journal's commit moves a file the suite declares in `before`, or the install's reach is unknown there, while some test files last ran elsewhere | the test files read from the journal's commit | the `before` sentence or the install's reason, then `, so every test file read from the journal's commit <commit> runs` |
| The install's reach is unknown for the commit where some test files last ran | those test files | `N test files last ran at <commit>, and <the reason>, so they run` |
| A changed module was recorded from a text nobody kept | every test that ran any region of it | `N changed modules were recorded from a text the journal's own commit does not hold and the cache did not keep, so every region of them was charged rather than read` |
| The record names no commit, and `--since` names the base | every test that ran a changed module | `the journal names no commit, so none of its line ranges could be checked against the text they were cut from; every changed module with a row was charged whole` |
| Some test files last ran at an earlier commit | those files are charged what changed from their commit to the tree | `N test files last ran at <commit>, before the journal's commit <commit>, so they are charged what changed from <commit> to the tree, read in the journal's lines` |
| Some test files last ran at an earlier commit, over edits that were not committed | those files are charged what changed from the text they ran over to the tree | `N test files last ran at <commit> over uncommitted edits, before the journal's commit <commit>, so they are charged what changed from the text they ran over to the tree, read in the journal's lines` |
| The run of some test files did not record which edits were not committed | those files are charged what changed from their commit to the tree, and at the journal's commit also what changed from an edited text that was kept | `the runs record does not say which uncommitted edits N test files ran over, so one taken back since may not be seen:` and up to three of those files, with a count of the rest |
| The text one of those edits held is not in this cache, the run did not measure the file, or folded shards ran over different texts of the file | every test of that run that ran any region of the file, or imports it when the run did not measure it | `N test files last ran at <commit> over N uncommitted texts not known here, so the files are read as changed whole: <files>` |
| Some test files last ran at the journal's commit, over edits that are gone from the tree | those files are charged what changed from the text they ran over to the tree | `N test files last ran while the tree held texts it no longer holds, so they are charged what changed from those texts: <files>`, and where no text of a file is kept, `; no text is kept of <files>, so they are read as changed whole` |
| git cannot write the diff from an earlier commit to the tree | the test files that last ran at that commit | `git could not write the diff from <commit>, where N test files last ran, to the tree, so they run` |

When the lockfile comparison finds a package version changed, the current
source graph identifies its importers. Those files are read as changed whole,
and a note names the packages and the files. See
[what a bumped package reaches](changes-before-and-beyond.md#what-a-bumped-package-reaches).
If the source index could not be refreshed after an install
change, the reach of that change is unknown. At the gate, the test files that
last ran at the commit with that install difference stay in the run. The same
holds for a changed file the record holds no measurement of and no test declares:
only the index says which tests import it, and one that was not updated may lack
that import. For any other change, the selection is the one it makes with the
index as it stands, so a test behind an import the index lacks can be skipped.

Three doubts stop the command instead of widening it, because an answer would
look like a clean one:

- a record that exists but cannot be reached: `A reader that treated this as "nothing recorded" would pass over a record it holds and look exactly like a clean answer.`;
- a record that names no commit, with no `--since` to name one: `a selection measured from a guess would skip test files for lines nobody changed.`;
- a file of runs kept beside the journal that cannot be read, when no `--diff` is handed in: `a selection that guessed would skip tests that should run.`

When a suite declares nothing in `before`, every run says so:

```text
the suite unit declares nothing before reach, so a change to its runner config or the setup it loads is read like any other file; name them in `before` in variance.config.json to run the whole suite when they change.
```

Read that line as a to-do. Until your runner configuration and global setup are
in `before`, a change to them is judged like any other file, and a file no test
imports keeps no test in the run.
[How a change before reach is declared](changes-before-and-beyond.md#how-a-change-before-reach-is-declared)
shows the declaration.

## Ask for a local answer with `--local`

Running every test file is the right answer for a gate, and minutes of every
core on a laptop where you want a verdict after each edit. On a local run, no
evidence means no test. `variance select --local`, or
`VARIANCE_AUTHORITY_LOCAL=1` beside `VARIANCE_AUTHORITY_SINCE` for a runner's
seam, answers the first five doubts in the table with the tests evidence
reaches, never every test file:

- **The tests that import a changed file.** The
  [source index](source-index.md) lists the importers of each changed file, and
  the test files among them run, and no other: one the record holds is on the
  skip list, and one your runner finds that neither the index nor the record
  holds does not run either.
- **Nothing for a file the index does not hold.** A lockfile, a fixture read
  with `fs`, or prose selects no test file, and stderr names it. A file your
  tests read without importing it is declared with `/// <depends path="…" />` in
  the module that reads it, and a change to it then runs the tests that load
  that module.

A diff that moves a file the suite declares in `before` still runs the whole
suite: the declaration asks for it. Under `VARIANCE_AUTHORITY_BUDGET=<seconds>`,
the ceiling of recorded test time an edit loop sets, that run is cut to the test
files the diff edited: those the record times, shortest first, as many as fit,
and a new one it does not time yet, which runs outside the ceiling. The rest of
the suite is left for CI, which runs it whole, and the first note says why.

The change is the diff from `--since`, else from `HEAD`'s merge base with the
mainline, else from `HEAD`. A `--since` git cannot read is refused, never
answered from another base, and when no base gives a diff the command exits
non-zero rather than guess.

The first line names the doubt and how many test files the importers selected.
The test files it left are on the skip list and named on stderr; `--format
json` lists them under `fell.left`. A run without
`--local` reads them from the commit they last ran at, so the next full run runs
them.

`--local` is never on by default, and CI should not set it: it is for a run
whose answer you check again before the change merges. The whole run on main
[catches what it hid](#the-whole-run-on-main-catches-what-a-skip-hid).

## A file nothing connects to a test keeps none, and is named

A changed file can have no row in the record: no test executed it as code. The
selection then asks the file graph which measured files import it, and charges
the tests that loaded those, with the verdict `unread (…) — every test that
loaded its nearest measured importers is charged`. A stylesheet or an image a
component imports is answered this way.

When neither the record nor the file graph connects the file to any test, the
file keeps no test in the run. This is one of two places a doubt narrows
instead of widening — the other is [an unseen load](#what-no-record-shows) — and
it is deliberate: a README, a changeset or a design note would
otherwise run your whole suite on every edit. The run names every such file:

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

A suite with `"relations": false` asks the graph for no importers of a changed
file. It still follows two things: a `/// <depends>`, to the tests that ran the
module holding it, and the imports of a
[Node program a test started](#a-test-that-starts-a-node-program-runs-when-that-program-changes).
Any other file its tests rest on goes in `before` or `preconditions`. In every
suite, a file that `ignore` matches selects only through a `/// <depends>` or
`preconditions`, never through `before`.

Two settings narrow on purpose, and print a line when they do:

| Setting | What the output says |
|---|---|
| `relations: false`: the suite asks the file graph for no importers | `the suite declines relations, so N changed files its record did not measure keep no test in the run; a file the suite rests on is declared in its \`before\`` |
| `ignore` globs | `the suite ignores N changed files by its \`ignore\`, so only a \`/// <depends>\` on one runs a test for them, or a \`preconditions\` entry, which runs every test of its run` |

In the JSON answer these files are under `unread`, `declined` and `ignored`.

## A test that starts a Node program runs when that program changes

A test can run your code in a process of its own: it starts a command line with
`spawnSync(process.execPath, [script])`, or a runner over a fixture. The record
holds what the test's own process ran, so it names nothing the program loaded.
It does name the program, and the module that started it, when the test ran
under Vitest, Rstest, Jest, `node:test` or Playwright. Selection follows the
program's imports from there: a change to the program, or to any module its
imports reach, runs the test, and the reason it prints is that path. A module you
rename or delete is a change to every program that loaded it. You declare
nothing. A built program is followed as its source: when the test starts
`dist/bin.js` and the [source index](source-index.md) finds the source it was
built from, a change to that source runs the test.

**What selection cannot read of a program runs no test.** It is as unknown for one
change as for the next, so it says nothing about yours. When a test that started
such a program is left out, the run names it:

```text
test/cli.test.ts is not run for this change: test/helpers/run.ts starts bin/tool, whose imports selection cannot all read; a `/// <depends>` in test/helpers/run.ts, naming the source the program loads, makes a change there run it; only what such a line names is followed
```

Such a program is inline code, an installed runner, a script the test writes, a
file of yours in a form the source index does not parse, such as an
extensionless `bin/tool`, or one that loads a module by a path built at run time.
A program that imports such a file, at any depth, is named the same way, and a
change to a module selection can still reach from it runs the test. A file that
needs a loader, such as a `.vue` component, counts as data: a change to it runs the
test, but what it imports is neither followed nor named. To connect the
rest, name the source it loads, in the module that starts it or in the test:

```ts
/// <depends path="../../src/cli.ts" />
```

From then on a change to `src/cli.ts`, or to any module its imports reach, runs
the test. No new recording is needed: the line is read from the tree you select
in. A test that starts a runner with your own plugin inside needs the line for
the plugin. Until it is there, a change that breaks the plugin passes selection,
and the note is where you see that the test did not run.

A line connects the source it names, not the whole program, so the program stays
named after you add one.

The output names five such programs and counts the rest; `--format json` holds
every one under `unfollowed`.

- **A program that reads a file without importing it**, such as an entry it
  hands to a bundler, names that file in its own `/// <depends>`.
- **Playwright runs several spec files in one worker**, and each of them answers
  for every program that worker started. A declaration in the module that starts
  the program answers for all of them.
- **A command counts as a Node program** when it is `node`, a script whose first
  line names Node, or reached through `npx`, `yarn` and the like.
  [What the watch does not see](execution-record.md#the-coverage-file) lists the
  rest, and gets no note.
- **A test that starts only `git`**, or another program that is not Node, gets no
  note either; what that program reads is
  [a read the code does not import](#what-no-record-shows).

A test file recorded before its recorder could watch for programs runs once, and
that run records the answer. For a JUnit suite, build [the agent's jars](jvm.md) again before
that run: an older agent does not say that its tests cannot be watched. pytest, Cargo, the JVM, a journey file, a
test that runs in a page and a story cannot say what they started, so a change to such a program selects their tests only
by the other evidence; one line of the output says so. A suite of kind
`job` is not affected: its recorder follows every process the command starts.

## What no record shows

A record shows what ran. A few ways a test can depend on a change leave no
trace a record or a file graph can read:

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
- **A Node program started where no test is watched.** A program started by a
  global setup, by Playwright's `webServer` or a setup project is charged to no
  test and gets no [note](#a-test-that-starts-a-node-program-runs-when-that-program-changes):
  name what it loads in `before`.
- **What a started program runs beyond its imports.** Selection follows the
  program your test starts, and prints no note for a program that one starts in
  turn, a worker thread, or a hook registered with `module.register`. Name it with
  a `/// <depends>` in the module that starts or registers it. The same goes for a
  file of yours that an installed package loads, and for what a file that needs a
  loader, such as a `.vue` component, imports.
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
  - A file you edited before the run and put back while it ran. Its tests are
    selected only when it is a source file whose edited text an earlier run kept,
    and not when they ran at a later commit than the record's and the file
    changed between the two.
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

None of these is a doubt the run can detect, so none of them widens the run.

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
short list above, and for what a `--local` run left out when the record could
not answer. Such misses are real, and measured on this repository: one
narrowing that read less than the record holds dropped 3 of 2,000 tests a run of
everything kept, and killing mutants found five selection defects, each of
which returned a smaller answer with nothing in it looking wrong. A local run
accepts that kind of miss for a verdict in seconds; a gate does not, and the
whole run on main is where one fails.

## Some of the safeguards are model-checked

Some mistakes in a selector look like success: a test that should have run is
skipped, and the run is green. So some of the rules for when a skip is allowed are
also written as models in
[TLA+](https://lamport.azurewebsites.net/tla/tla.html), a language for describing
a system's states precisely enough for a program to visit all of them. For
selection at a gate, the models cover these decisions:

- **Whether the evidence is good enough.** A test with no recording, with an
  incomplete one, or with a dependency graph older than a package update must
  run.
- **Which text a test is compared from.** A test is compared from the files as
  they were when it last ran, edits you had not committed included. Committing
  those edits runs nothing again, and taking them back afterwards runs the tests
  that ran over them, for every file whose text the record keeps. When a pull request gets another push, or the main branch
  moves, a test whose code changed since it last ran must run.

On every pull request to Variance Authority, CI does three things:

1. It checks each model in every state the model can reach.
2. It checks deliberately wrong versions of the rules, such as one that trusts a
   missing recording or an out-of-date dependency graph, and requires each one
   to break a property. A model that accepts a wrong rule fails the check.
3. It replays cases from the models against the real code. For selection after
   a package update, that means real git checkouts, a real test run, and a
   comparison of what was selected with what the model expects.

Other models cover reusing records in a merge queue, joining the records of a
sharded run, and keeping a visual approval.

This is not a proof of the whole product. Each model is small and covers one
decision. No model covers the step that matches your changed lines to the
regions each test ran, a change to a file listed in `before`, or a diff that git
cannot produce. The models also assume the record is right about what
ran, so the dependencies listed in [what no record shows](#what-no-record-shows)
are outside them.

## How sure you can be of one run

You do not have to take a selection on trust. Each run says what it read:

- the first stderr line says how many test files were skipped out of how many
  the record holds whole, or why nothing was;
- one `read` line per changed file says how it was read, and an `unread` line
  says why it could not be;
- every `unseen` line is a test the graph could not connect to its load;
- under `--format json`, `selected` lists each test that runs with the regions
  that put it there, and `incomplete`, `unread`, `declined`, `ignored` and
  `stale` list the rest.

Read the output of your next run with three questions:

1. Does the first line say `skipping nothing:`? Then the reason is the thing to
   fix, or to accept.
2. Is any changed file `unread` with `the record and the file graph hold
   nothing about it`, and does a test read it? Then declare it.
3. Is any test `unseen`? Then its load is invisible to selection until the
   import is static or the file is declared.

A run with none of these left is as sure as its record: every skipped test ran
before and did not touch what you changed.

## Try it before it skips anything

You can watch selection on your own pull requests before it leaves out a single
test file. Keep running the whole suite, ask `variance select` what it would
have run for the same change, and compare the answer with the test files that
failed. Nothing in CI is skipped, so the cost is the whole run you already pay.
The answer reads the mainline's record, so the run needs no recording of its
own; if your job records anyway, [what that costs](selecting.md#what-recording-costs-while-the-suite-runs)
is measured.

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
in the answer, or in none of it, such as a test file the record has never
seen, is one selection would have run. When `widened` is set, selection fell
back to the whole suite: the first line on stderr reads `skipping nothing: <why>.`,
`skip` is empty, and nothing can be a miss.

A fallback and "nothing to run" are different answers, and the first line tells
them apart. `skipping nothing: <why>.` means selection could not establish what
to run, and [every doubt](#every-doubt-about-the-record-is-named-first) is named
there. `skipping N of M test files recorded whole: none covered a changed line`
means it could, and found nothing the change reached. Count how often each
appears: a team whose pull requests mostly fall back would save little, however
few misses it sees.

What this path cannot tell you:

- **Zero misses is not proof.** Most pull requests fail nothing, and only a
  failing one can show a miss. With no misses in 30 failing pull requests, the
  rate could still be as high as one in ten at 95% confidence; 300 bring that
  bound to one in a hundred. Report a miss count with the number it was counted
  over, never alone.
- **It reads whole test files.** `select` names files; whether a failing case
  inside a selected file was one the edit reached is a question for
  [`variance covering`](agent-code-review.md), one change at a time.
- **It keeps nothing for you.** `variance select` answers one change. Saving
  each `selection.json`, joining it to that run's failures and counting over a
  window is yours to do.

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
