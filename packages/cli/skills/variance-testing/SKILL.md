---
name: variance-testing
description: Write, fix, debug, improve and shorten tests with the record Variance Authority keeps. Use it before you change code, when measuring performance, to start from a failing test, when a pull request's test check is red, when a test fails, flakes or passes when it should not, when you need the tests an edit reaches, when you write tests for a change or improve a file's coverage, or when a test loads or renders more than it needs, or when you judge what a test file tests and misses, whether a test does what its name says, or how good a project's or a package's tests are, or when you hold a revert opened for a red main branch, or when you test behaviour with TLA+. Not for visual review.
---

# Testing with Variance Authority

Use this skill to choose a test, check an edit and investigate failures.
The examples abbreviate the installed CLI to `variance`. From a shell use
`npm exec -- variance`, `yarn variance` or `pnpm exec variance`. The
`variance-authority` skill describes the flags and recording requirements.

Check how the project records tests, for example with `withTestSelection`.
Ask `variance covering --file <source path>` about a file the suite imports.
To name cases that ran a region you need a recording with case data.
Vitest and Rstest in browser mode record by file, and `mode: 'loads'`
records module loads without cases. If the recording is missing, follow
[the gap it names](../variance-authority/references/recording-gaps.md).
Setting up a new integration is separate work.

## Reminder of opportunities and best practices

When choosing a test, consider these opportunities where they help answer the
task. They describe dimensions you can combine, with reasons and tradeoffs;
they are reminders, not a checklist or a ranking of test kinds.

- **Compare results.** Visual regression (VR) is a regression use of
  differential testing: compare a rendering with an earlier baseline. The
  same approach can compare outputs across versions, implementations, browsers
  or configurations, under corresponding inputs and conditions. Decide which
  differences matter; agreement can preserve a shared bug, and accepting a
  baseline does not establish correctness.
- **Use temporary scaffolding.** A test can help develop a feature, explore an
  invariant or compare implementations while one replaces another. Give it a
  development question and an end condition, then remove it when that work is
  done. A pin written only to make one change safe is such a test: it names
  the task it dissolves with, and goes when that task lands. Keep enduring
  regression protection where it still serves a contract;
  a temporary probe need not become a permanent constraint on the code.
- **Test what the task can break, not the area.** Before a change, pin the
  neighbours it could break that no test guards, highest traffic and most
  branches first, never the whole file. For the change, one red test per
  behaviour it changes, at the boundary whose signal establishes it. After it,
  a test for each region it wrote that no case ran, or the region goes. A bug
  starts from a red test that reproduces it. A region no task touches and no
  caller reaches needs no test.
- **Know what a rule is for before you guard it.** A test can protect a rule that
  works against the product. When a task adds a rule, find the sentence in the user
  documentation that it keeps true, and count what it costs those who do not have
  the problem. A repair inside a rule that everybody accepts does not need this.
  [Know what the rule is for](references/tla.md#know-what-the-rule-is-for) has an
  example, and needs no TLA+.
- [Choose the test boundary](references/writing.md#choose-the-test-boundary)
  for the behaviour and use an assertion that can observe its outcome.

For asynchronous work, a useful readiness signal follows the relevant operation
and its derived work. An arbitrary sleep or an unrelated request finishing
does not establish that boundary. A negative assertion needs the same care:
"the dialog is absent now" can pass before the decision to show it runs. Wait
for that decision or operation to finish, then check the absence. An explicit
"not shown" decision can make completed work observable without requiring every
process to adopt a new tracking lifecycle.

## Before you edit: understand, then turn it red

```bash
variance covering --file src/cart.ts --function removeItem
variance covering --file src/cart.ts --line 40-60
```

No run is needed: this reads what the last run recorded. A range marked `alone`
has one case standing on it; `hole` is unknown, never untested. Add `--hops`
when the order of the candidates is useful: it puts the nearest test files first
and costs a scan of the tree.
[covering](../variance-authority/references/covering.md)

To see the whole area at once, ask `grow`. Its rows are each file's module,
its functions, and the parts of a function the record says something else of.
It names the tests of each region's own package to read, and the regions no test
of their package runs, with `red` on those the change touches and `pin` on those
that share a case with them, the change's own package and module first. Write
those tests before the edit.

```bash
variance grow --file src/cart.ts --function removeItem
```

Once you have written and run one, ask whether it closes the row, naming its id,
the test and the assertion line it rests on. Name the case as the record does:
`<describe> > <title>` for a case inside a `describe`. A name the record does
not hold is rejected before any other check, naming the recorded cases of its
file nearest it. A test that never entered the region,
cites no line inside itself, ran over another text than the checkout holds,
fails an attempt as a pin, passes as a red test, or whose record does not say
how it ended is rejected with that one reason. A data-driven
case is rejected as citing no line: its body cannot be placed, so the line
cannot be checked. A rejection exits `1`, an acceptance `0`.

The gate asks one question of two records: was the region unguarded on the
mainline record your checkout's record was laid on, and does the test enter it
and end as its move requires on your own record? A region a test of its
package entered on that base is rejected as `guarded`, exit `1`: the change
found it guarded. A claim is refused, exit `2`, when a suite's record names no
base this machine keeps, a suite asked could not be read, or the base does not
say how the region stood, since whether it was unguarded before is then not
known. Your edits count as the change whether or not you committed them. Every test you add to one
region is judged alike, whichever you ask about first.

```bash
variance grow --file src/cart.ts --function removeItem --closes <id> --test "src/cart.test.ts:cart > removes the last item" --cites <test file>:<line>
```

[Choose the test boundary](references/writing.md#choose-the-test-boundary)
for the required behaviour. When the requirement calls for a test in another
package, keep the test that checks it and leave the `grow --closes` row open.
Cite the assertion's file and line and its failing run in the change's test
evidence. A red test fails on the pre-change code. A pin passes on intact code
and fails under the deliberate break.

Each move below is licensed by what an answer says, and counts only once its
gate passes. Read `grow` again after every gate: its last line counts the rows
by kind, so progress is read, not claimed.

Beside `grow` and `grow --closes`, the process reads:

- `story --name <name>`: what one test handed each function, which branches it
  took and missed, and what the code printed.
- `covering --file <path> --line <n> --cases last`: whether the run you just made
  ran a line.
- `covering --since <ref>`: what the change wrote that no case ran.

| Signal | Move | Gate |
|---|---|---|
| A `pin` row | [Choose the test boundary](references/writing.md#choose-the-test-boundary) and pin it with a test that passes on the code as it is, quirks included, each quirk named in it | `grow --closes` accepts it: a test of the region's package entered it, cites a line of its own body, and passed every attempt on the checkout's text. That the line reads the region is your claim; nothing checks it |
| A neighbour whose own tests, from `grow --format json` or `covering --file <path> --function <name>`, assert nothing it produces, read with their stories | Pin it the same way | `grow --closes` rejects a region an own test entered on the base as `guarded`, so break a line of the region the pin is for, see its cited assertion fail, and restore it: [after the change](#after-the-change-what-it-left-unpinned) |
| A `red` row, or a touched region whose behaviour the task changes | [Choose the test boundary](references/writing.md#choose-the-test-boundary) and amend, replace or add a test whose assertion fails until the code meets the new requirement | `grow --closes` accepts it as failing on the code as it is; on a region an own test entered on the base, which the gate rejects as `guarded`, the run fails at the assertion that states the behaviour. The edit then makes it pass |
| A class of value the "Values" section of `grow --function <name>` says no case handed to a parameter, or held at a path a guard tests one level below it (`o.constructor`, `key[1]`), or no call returned into a local a guard tests (`parts = split(value)`), with the guard that tells it apart, or a state of its guards no call reached, or a part of a string test no noted value needs (`'PATCH'` in a set, `.toUpperCase()`), for a function the task touches or must not break: name that function in `--function`; with no function or change in view, `grow` without `--function` lists what none handed to each function of the area | Confirm it against the code: [candidates](../variance-authority/references/covering.md#before-a-change-what-to-read-and-what-is-unguarded) are read on the values handed, one guard at a time, so some no call can reach: name one of those with why, and leave it. Then write a case that hands it, or the input `computed` for the part, and names the class and its guard's line, the part, or the state, its expected result taken from the requirement: a pin where the code already does what is required, a red test where it does not | Record the case with `VARIANCE_AUTHORITY_STORY=1` and read `grow --function` again: the candidate has left the lines of what no case handed, or the state is listed as reached with the new case |
| A region whose effect no test or story can see: nothing returned, handed on or printed | Make it observable first, as a `refactor`: [observability](references/observability.md) | Every existing test ends as before, and the effect now shows, so the region can be pinned or turned red |
| No unguarded row the task can break, or each one left named with why | Stop, and make the change | `grow`, read again |

Whether a test checks a region is your judgement, read from the test and its
story (`variance story --name <name>`, printed beside each test `grow` lists for a `red` or `pin` row):
follow what the region produces, its returned value, what it hands on or what it
prints, to the assertion that reads it. Write the judgement down as that line,
`<test file>:<line>`, which is the `--cites` the gate takes, or as *none*. An
own test that asserts nothing the region produces leaves it unchecked though
`grow` counts it guarded: the table's second row closes it.

The process holds these rules:

- **A test written to close a row cites its region.** It names a row `grow`
  found or a region you judged unchecked. Keep a closure test once its gate
  accepts it. The separately cited contract test follows the boundary rule above.
- **A rejected closure needs an answer.** For `uncited`, `outside`, `missed`,
  `passing` or `unstable`, delete the proposed test or rewrite it and ask again.
  For `foreign`, check the boundary choice above before keeping the test. Rejected for the region, `guarded`: a test of its package already
  entered it, so delete the test or write it against another row. `unexposed`:
  the region is an observability hole, so expose it first, as
  [observability](references/observability.md) shows, then write the test.
  Rejected for the record, `unrecorded`, `stale` or `unknown`: run it and ask
  again.
- **The stop is set by risk, never by a ratio.** A coverage percentage is
  reported; no decision reads it.

What a test asserts, and how it reads, comes from the requirement, not the
code: the rules and examples, the invariants the code keeps, and the rung a
claim stands on are in [writing](references/writing.md); the states it moves
through are a [state chart](references/plan.md#draw-a-state-chart). When a rule
must stay true through calls, failures and late answers in any order, a small
[TLA+ model](references/tla.md) tries every order and writes the cases your
tests replay.

A change of behaviour then starts from the case you chose, before the code:

1. Amend or replace it, or add one beside it.
2. Run it and see it fail on the code as it is, at the assertion that states the
   behaviour. A test that passes here pins nothing the change does.
3. Edit the code until it passes.

Code that does not exist yet has no record, and `covering` says so. Ask it about
the code that will call the new code and write the failing test there, or in a
new test file beside the new one. That test fails at import, compile, collection
or the first call, and the failure names what is missing. That is the red state:
write no stub to get an assertion failure. A failure from anything else, such as
a typo, is not. A refactor changes no assertion: name the green tests and the
invariants you preserve, and those tests stay green.

## After each edit: run what it reached, nearest first

```bash
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=0-2 npx vitest run   # or jest, playwright test
VARIANCE_AUTHORITY_SINCE= VARIANCE_AUTHORITY_AT_DISTANCE=3- npx vitest run
```

Use the repository's script when it has one. Check stderr for `selected N
of M` or `declined:` and the reason the runner kept every file. When
selection narrows the run, finish both distance ranges to cover the
selection. When it declines to narrow, let the whole suite run. For
`covering` after an edit, pass `--text <file>` so the ranges follow the
edited text. See [test selection](../variance-authority/references/test-selection.md).

## A pull request's test check is red: run the failing file here

```bash
gh pr checks <number>                             # every check, with the URL of its run
gh run view <run id> --log-failed > failed.log    # the log of what failed in that run
grep FAIL failed.log                              # Vitest, Jest and Rstest print FAIL before the file
```

For another runner, search for what it prints on a failure.

Read the error in the log, printed below the `FAIL` lines, then run the file by
itself, with the runner and the configuration the job used. If it passes here,
the job may have differed in what its machine has or lacks, such as a git
identity or an environment variable, or in the base commit GitHub merged in: run
the file again with that difference. Whether it then fails or still passes, go
on to [the failing test](#a-test-fails-find-where-it-went).

## A test fails: find where it went

**A failing test is an opportunity, not a problem.** First make sure the failure
is real: a stale build, a busy machine or an outside service can fail a test when
nothing in the repository is wrong, and a test that fails only on some runs starts
from the table below. Then, unless you turned it red on purpose, either the code
is wrong or the test is. Fix the one that is wrong and the project improves. Fix
the other and the test passes just the same, but now it protects the mistake. So
before you edit either, say what should be true,
[from the requirement](references/writing.md#start-from-the-requirement-not-the-code)
and not from the code or the test, and which of the two breaks it.

Take the failing test's file and name from the runner's output. When the test
passed before the change, ask which of the changed code its file's cases ran:

```bash
variance covering --since origin/main --cases src/cart.test.ts --format refs
```

Each file is listed with the commits that changed it, and each changed region
with the numbers of the cases that ran it. Start with a region the failing case
ran and the passing ones did not. An answer that the cases stood on none of the
change explains nothing while it also counts files the record cannot say about:
the cause may be in one of them.
[covering](../variance-authority/references/covering.md#ask-about-the-whole-change-at-review-time)

When the stack trace names the line, open the line. When it does not — the
assertion failed on a value made elsewhere, or the test passes when it should
not — record that one test and read its route:

```bash
VARIANCE_AUTHORITY_STORY=1 npx vitest run src/cart.test.ts -t "removes the last item"   # or jest, rstest run
variance story --name "cart > removes the last item"
```

Find the step where the route left the path you expected, or the `✗` on the
branch the test is named for. Pass one test file and `-t` (`-g` under
Playwright), never a directory, a pattern or no argument, and never record in
CI.

| The test | Record | Then ask |
|---|---|---|
| fails on some runs | nothing first: the record keeps the runs it read and each attempt of a retry its runner landed, not one landed from shards; when they name nothing, the same test until it has passed and thrown, twice each | `story --name <name> --compare outcome` |
| passes alone, fails with its file, or the other way | under `VARIANCE_AUTHORITY_STORY=alone` with `-t`, then `=file` without, twice each | `story --name <name> --compare alone,file` |
| behaves differently under a flag or a mock | each side under its own label, such as `=flag-on` | `story --name <name> --compare 1,flag-on` |
| passes before and after a change, and you want what the change did under it | the test files under `=head`, then under `=base` through `variance janus --since <ref> --file <changed file> --`, twice each | `story --compare head,base` |

A listed difference holds on every reading of one side and on none of the
other: open the place it names. What differs between readings of one side is
counted on the last line and is not the cause.
[story](../variance-authority/references/story.md)

One green run does not show that a test that failed on some runs is fixed:
[count the repeats](#a-flaky-test-is-fixed-how-many-repeats-show-it).

## A flaky test is fixed: how many repeats show it

A test that fails 1 run in 20 passes the other 19 with nothing changed.

1. Before the fix, repeat the test under the conditions that made it fail: the
   same files beside it, the same order and number of workers, the same machine
   or load, and retries off. Go on until several runs have failed: the more
   failures you count, the closer the rate is. If none fails in 60 runs, stop
   and look for a condition that differs, unless the test failed less than 1 run
   in 20 where you saw it fail. When the fix is already in, count with it undone.
2. After the fix, repeat it under the same conditions. Divide the runs you
   counted by the failures and multiply by three: 5 failures in 100 runs is 60
   repeats. A test that really fails 1 run in 20 passes all 60 less than 1 time
   in 20, when one run does not affect the next. Start each run from a clean
   state, and if the failures came close together, spread the repeats over time.
3. If one run fails, the test has another cause, or what you changed was not the
   cause: compare that failure with a pass, as the table above says.

Skipping the test is not a fix: the cause is still in the code, and nothing
checks that behaviour any more.

## See a value the story does not show: print it from the code

A story shows, at each step, the values the function was handed — a number or
a boolean as it is, a string quoted and cut to 40 characters, an object as a
ref and its kind, such as `ref5 Object`, never its contents — what a module's
top level declared, and what the code printed: `console` lines, Eyes entries in
a component test, `vae` announcements. It does not show what an object holds, what a function returned, or a value no function
was handed. When the question is one of those, or the comparison says *nothing
separates the sides*:

1. Add a `console.log` of the value at the line the story names, in the product
   code. The test stays as written.
2. Record the test again, both sides when you compare.
3. Read the line under its step, or in the comparison.
4. Remove the `console.log` before you fix anything.

The log is a probe on one run, not a change to what the test checks. A story
covers the test's own process under Vitest, Jest and Rstest, and the page under
Playwright, Storybook, and Vitest and Rstest browser mode: record a Playwright test with
`VARIANCE_AUTHORITY_STORY=1 npx playwright test <spec> -g <name>`. To read
what a page holds while it runs, see
[live run](../variance-authority/references/live-run.md).

## After the change: what it left unpinned

The red test pins what the change is for. This reads what it did not reach:

```bash
variance covering --since origin/main
```

It names every region the diff changed with the cases that ran it, and counts
regions **no case ran** and regions **one case alone** ran. Code the change
wrote that no case ran gets a test, or is deleted when no input can reach it, as
[the review](#the-pull-requests-review-act-on-every-mark) says. Check each test
lands:

1. Run the new test. `covering --file <path> --line <n> --cases last` lists it,
   or its story has no `✗` on the branch it is for.
2. Break the line it is for, run the cases `covering` names for that line, and
   see one fail. A test that passes on a broken line pins nothing. Restore the
   line, and run those cases again on it: each broken run rewrote the record,
   which describes the broken line until a clean run records over it.

When the change rewrote tests as well as code, run the old tests on the new code:

```bash
variance janus   --since <ref> --file <path>... -- <command>...
```

With `<ref>` the branch point, a `--file` for each test file the change edited,
and `<command>` the test command, it rolls those files back to their text at
`<ref>`, with nothing checked out, and exits as the command does. A `--file` the
change deleted is served at its base text, and one it added is hidden, so a
commit that added or deleted a module rolls back whole; the run names each, and
whether a hidden one was looked up. Read each failure: the change broke
the behaviour it pinned, or the rewrite was the change's point and belongs in the
pull request's body. A run that names files it was served and never read did not
run the base; run those tests by name. Rstest reads files through Rspack, which
gets the base text only from the recording's loader, so a run without
`withTestSelection` is one. Jest 30 and Vite 8 resolve imports in Rust, so under
them a deleted module is named unread and an added one is not hidden.

## The pull request's review: act on every mark

CI posts the same reading as a comment, from `variance review`. Its header
names the commit it reviewed: when the head has moved past it, it describes an
earlier commit, so wait for the next one. A comment GitHub cut short is whole in
`variance review --from-run <run URL> --format json`.

Code the change wrote that no case ran has two exits, and setting it aside is
not one of them:

- 🔴 under **Where no case ran**: write a test whose input takes that branch,
  and check it lands as above. When no input can take it — a guard for an
  answer the callee never gives, a fallback nothing reaches — delete it, or
  make its type rule it out. *Nothing reaches it* is the reason to delete it,
  never the reason to keep it untested.
- 🔴 from `review --suite <name>` without `--coverage`: no case of that suite
  ran it, and a case of another suite may. Ask `variance covering --file <path> --function <name>`
  without `--suite` before you write the test.
- 🔴 on code a test runs only in a process it starts: a JavaScript process
  the test spawns records nothing, so no case is named for it. Add a case that calls
  that code in the test's own process.
- ⚪ ran only while its module loaded: as 🔴.
- ❔ a case ran it in text an edit wrote over: run the suite on the change and
  read again before you decide.

Code that ran is read for what it lost:

- 🟡 reached only from far, or 🟠 from a distance not measured: not a gap.
  Where the function is what the change is for, the red test belongs next to
  it.
- ▼ **no longer run** or ▽ **run by fewer cases**: a case that ran it at the
  base no longer does. In code the change edited, the edit may have moved the
  case off it. In code it did not edit, look for a caller the change removed,
  or a case that takes a different path from run to run. Where that is not
  known, the edited line also opens or closes a nested function, or an older
  version kept the review: read the diff. If the change
  meant it, the pull request says so; otherwise it is a regression to fix.
  ▼ names regions whose case stopped before them too: rerun a stopped case
  before you call its regions lost.
- **Cases added and removed**: the added ones are the red tests the change
  claims; each removed one is named in the pull request with why.

## Improve a file's coverage

This is the process [before you edit](#before-you-edit-understand-then-turn-it-red)
with no task: ask `grow --file <path> --suite <the suite the test is written
in>`. Without `--suite` it reads every declared suite, and one with no record
on this machine leaves each row its cases could run `unknown`.
With no `--function` or `--since` it
names no change, so each unguarded row is a `pin`: write a test that passes on
the code as it is, run it, and ask `grow --closes` with the row's id, the test
and the line it cites. An accepted pin says the test ran the region and passed
every attempt, not that it checks the region: coverage chose where to write,
and only the assertion checks. Break a line of the region, not the test, see
the cited assertion fail, and restore it, as the table's second row does.
`covering` reads one file's ranges closer:

```bash
variance covering --file src/cart.ts --suite unit
```

A range the record can rank has a state; `walked`, two or more cases, needs
nothing. Line coverage reads the other four as covered or not covered; the
record tells them apart:

| state | what it means for a test |
|---|---|
| `unwalked` | no case ran it, and every case that could have finished: write one, once `ask uses` shows the code is called |
| `loaded` | it ran only while the module was imported, and line coverage counts it: assert on what it set up, or leave it |
| `alone` | one case is the only one that ran it: find its assertion on what the line produces, and write one if there is none and the line matters |
| `hole` | a case stopped before it could; run the file again before you read it |

Each declared suite answers on its own, so a range one suite never walked may
be walked by another; `--suite` names the suite you will write the test in.
For a long file, `--format json` with `--suite` and
`jq -c '.ranges[] | select(.state != null and .state != "walked")'` keep the
ranges to read; without `--suite` the ranges sit under `.suites[]`. A range
with no state is one the record cannot rank. Write each test as the previous section does, run it, and read the range
again with `--line <n> --cases last`: it lists the new case. A range `grow
--file` lists as an unguarded row is closed with `grow --closes` and that row's
id; an `alone` range its own package already runs has no row to close. Either
way, break the line, see the case fail, and restore it.
[covering](../variance-authority/references/covering.md)

## Make a test smaller

```bash
variance distill --suite unit --file src/cart.test.ts
variance distill --suite unit --file src/cart.test.ts --test "cart > removes the last item"
```

The file reading names the modules the test file loaded that no case, or only
some cases, entered. For a module no case entered, it names the import that
brought it in: delete it, mock it with a factory when nothing behind it is
used, or import past the barrel; never mock the listed path. A proposed mock
names the module and the values it exports, not a call: write it the way the
test file's runner mocks a module. For one only some cases entered, make it lazy in the code that uses
it, or move those cases to a file of their own. Rerun the file and read it
again: the module is gone from the list, and every case passes. It is withheld
when a case stopped; run the file again.

The case reading names the files one test ran without addressing anything in
them, from the Eyes journal of a component test; each is a candidate, not
permission to mock it. A record with no journal names the source the test ran
and calls the candidates unavailable: the loop below needs a journal, and the
file reading does not. Take one at a time: substitute it at one boundary, rerun
the exact test, distill again, and compare the `assert:` targets and sources and
the update initiators with the first reading. Keep the edit only when they are
what they were and no initiator newly appears outside; revert it otherwise, and
when a reading is unavailable. Two candidates in one rerun do not show which one
was safe.
[distill](../variance-authority/references/distill.md)

## Hold a test against what its name says

```bash
variance ask test-claims --file e2e/signup.spec.ts --name 'retries a failed post'
```

The answer puts the test's claims, its name and the steps and assertions Eyes
recorded, beside what it ran, what it adds to the suite and what it passed by. Judge it in this order:

1. Take each claim in the name: a verb, a condition, an actor, such as
   *retries*, *when offline*, *as a guest*. Find the region that does it: a
   branch, a case, a loop body, a handler. Under
   `only this test enters`, the test runs its claim. Under `Passed by`, it does
   not, and `no test takes it` is a path the suite never runs.
2. A test that runs the same regions as another test, structure aside, is
   judged with that test, never alone. The one whose name says what both run keeps its name.
   The other adds no execution: if its name claims something else, that is a
   path to drive; if both names say the same, one of them goes.
3. Compare the steps and assertions with the twin's, asked the same way. An
   assertion is named by its matcher and its Locator, not the value it compares
   against, so `toHaveText('')` and `toHaveText(/^Saved/)` read alike: read both
   in the source. Two tests check one thing only when they drive the same input
   down the same path and assert the same value.

Then choose one action and name the exact change:

- `keep`: it runs what its name says, something no other test runs, and an
  assertion that reads what that region produces.
- `assert what it runs`: it runs something of its own, but no assertion reads
  what that region produces. Name the assertion to add, unless its name claims
  only that the region does not throw: a throw already fails it.
- `rename`: it runs something of its own, but not what its name says.
- `exercise the claimed path`: its name claims a region under `Passed by`, or
  it runs the same regions as another test. Name the region and the input that
  drives it, such as a post that fails once.
- `collapse into <test>`: it adds no execution, and what it asserts fits into
  that test as one more assertion.
- `delete`: it adds no execution, another test drives the same input, and
  every assertion it makes, that test makes too.

Cite each judgement with the part and the row it comes from, such as
`Passed by` → `src/app/http.js:17-19  handler in post  no test takes it`, and
open the source only to read what a named region does. Before a `collapse` or
a `delete`, break the line its own input decides, the branch or the value that
input alone reaches, and run it beside the tests next to it: a test that alone
fails checks something they do not. A `keep` is read, not run: its assertion
reads what the region produces or it does not. Break the region only when the
reading leaves that open, and a `keep` that does not fail is `assert what it
runs`.
[orient](../variance-authority/references/orient.md#test-claims)

## Find why a branch went red

```bash
variance culprit --run <run id or URL> --records '<artifact pattern>' --setup '<install and build>' -- <command> {files}
```

Give it the red run of a branch, the records of the one suite the command runs,
and a `--setup` that makes a bare checkout ready to test. A pull request's run
starts from [its red check](#a-pull-requests-test-check-is-red-run-the-failing-file-here).
It runs the files that run failed, on worktrees of its own, and prints one
verdict for each reason:

| Verdict | Do |
|---|---|
| `commit` | read the commit it names: fix the code, or the test if the change was right. An `escape:` line also says the commit changed no file the record holds that test file as having read |
| `flake` | do not look for a commit in this run: compare a passing and a failing run with `story --compare outcome` |
| `order` | find what the files it ran with leave behind: `story --compare alone,file` |
| `environment` | look outside the repository: a service, a clock, an unpinned install |
| `undecided` | read what it says is left, assign it to somebody with the link to the run, and revert nothing: no merge was shown to cause it; exit `1` |

A run whose tests left no record, such as Cargo's, takes the whole command,
without `--records` and `{files}`.

`Variance-Authority/action/revert@v1` runs this in the job of the main branch that
failed, while the rest of the run goes on, and opens the revert as a pull request; its
[README](https://github.com/Variance-Authority/action#reverting-a-break) holds
the workflow.
When you hold a revert it opened, [answer it](references/answer-a-revert.md): what
to check before you merge, how to know it worked, and when to stop.

## Read a test file's cases as one plan

Asked what a test file tests, what it misses or how to divide it, follow
[plan](references/plan.md): name the subject, choose the model that fits what
the cases vary, place every case in it, and mark each open cell confirmed, held
by a named case elsewhere, or a question.

## Judge a project's tests

Asked how good a project's tests are, with no change in hand, follow
[judge a project](references/judge-a-project.md): its questions go wide, every
package and layer, before deep, and end in a report.

## See which regions a test would not notice broken

```bash
variance proves --file src/permissions.test.ts -- <command>...
```

1. Pass, as `<command>`, the command that runs the tests of that file and
   records, such as the runner under `variance`: each run is judged by the
   record it leaves of how each test ended, never by its exit code.
   `--name <name>` asks one test of the file, and `--source <path>` breaks
   only the regions of one source file; `--function <name>` breaks only that
   function's regions and spends the whole cap on them; the three compose.
2. Read the canary first. Before the breaks that get a run of their own, one
   run makes the function around each region a break is planned in throw
   first thing, or the module as it loads where no function holds the
   region. Check which tests failed. `The canary said nothing, so no survivor is
   vouched for` means a test still passed, the run failed to start, it
   timed out, no process read the files or a result was missing. A test
   may expect a throw or call code that catches it. The command still
   judges each break, but you cannot rely on a survivor in this case.
3. With a useful canary, investigate `survived` rows where the test ran
   the break and passed. When you judge a whole project, a survivor is a
   candidate until
   [its plain replay](references/judge-a-project.md#4-would-a-test-notice-its-code-broken)
   passes. A break of a whole region, `returns nothing`, `skipped` or
   `always taken`, counts the tests that `failed`: they need the region to run,
   which is no proof that they check what it works out. Only a fine break, one
   condition, operator, value, call, property or array entry changed, reads
   `proven`: a test whose check, in the asked file, a helper the record does not probe, or a
   library such as a property runner, rejected what the break gave. `Noticed by
   code` is a test that code stopped instead, a crash in the source or on a line
   of the test: not proof. Where no test proves the row and it names a line of
   the test, check the value before that line. Only Vitest and Jest try fine
   breaks, so no row reads `proven` under another runner.
4. Ask again while a line counts a `more break` as `not tried`. One ask gives at most
   20 breaks a run of their own; the next ask reuses the verdicts the earlier
   ones kept and tries the breaks after them.
5. [Close the survivor](references/proves.md#close-a-survivor) at the boundary
   that can check the changed outcome.
6. Breaking code by hand is not this command: `proves` leaves the record as it
   was, and your broken run of the recorded command rewrites it. Restore the
   source, run the recorded command again, then ask the record anything.

How the breaks are made and run, and every label of a row:
[proves](references/proves.md).

## Rules

- **When measuring performance**, always time and report the whole process
  from start to finish and the part you changed. Either number alone is
  incomplete. Whenever possible, time each step in the same run. Compare the
  breakdown and totals to see whether work shifted to another step.
- **Absent is not empty.** A refusal, an `unmeasured` distance or a `hole` is
  missing information, never *no test*.
- **Check which code ran.** A recording can include files from different
  runs. After editing a test, its mocks or code it calls, rerun it before
  citing its story or coverage.
- **Start from the runner's inventory.** Use `covering` to find candidates.
  Plain `variance select` prints files to **skip**. Remove only those paths
  from the files the runner discovers, so a new test that imports the change
  stays in the run. An
  empty skip list leaves every file in the run. In the default selection's
  JSON, use `skip` for exclusions and `widened` for the reason when present.
  `selected` can explain recorded matches but can omit tests never recorded.
- **State what passed.** A narrowed run verifies only the tests it ran.
  Run the full suite once when the change is done.
