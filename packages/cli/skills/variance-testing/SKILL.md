---
name: variance-testing
description: Write, fix, debug, improve and shorten tests with the record Variance Authority keeps. Use it before you change code, to start from a failing test, when a test fails, flakes or passes when it should not, when you need the tests an edit reaches, when you write tests for a change or improve a file's coverage, or when a test loads or renders more than it needs, or when you judge whether a test does what its name says. Not for visual review.
---

# Testing with Variance Authority

A wrapped runner records which case ran which region of which module, on every
run. This skill is the order to ask that record in while you change code and
work on its tests. The flags, the refusals and the edge cases are in the
`variance-authority` skill beside this one; each step links the reference that
owns it.

Check the project first: its runner config calls `withTestSelection`, and
`variance covering --file <a source file>` answers rather than refusing as
`unrecorded`. If the runner is not wrapped, nothing below has a record to read,
and wiring it is product work, not part of the change.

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
- **Choose the degree of access.** White box tests use internal structure to
  target branches and invariants, with coupling to that structure. Grey box
  tests use selected internal knowledge, controls or signals while checking
  broader behaviour. Black box tests use the supported interface to check a
  consumer's contract, with less dependence on implementation and less detail
  when a failure needs locating. These choices are independent of test size.
  A tool recording internals, such as a story or the Eyes journal, does not by
  itself change the test's degree of access.
- **Read the right signal at the right boundary.** Choose the observation that
  establishes the behaviour: a returned value, persisted data, emitted event
  or rendered UI. A mocked call proves that interaction, which may be the
  contract; it does not also prove the downstream outcome. A completion event
  can tell you when to inspect the result; it does not replace that inspection
  unless the event itself is the promised behaviour.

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

These tests are candidates. Choose the case whose assertion states the required
behaviour, which may be a more distant integration test: proximity orders the
list, it does not decide.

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
| A `pin` row | Pin it as it is: a test that passes on the code as it is, quirks included, each quirk named in it | `grow --closes` accepts it: a test of the region's package entered it, cites a line of its own body, and passed every attempt on the checkout's text. That the line reads the region is your claim; nothing checks it |
| A neighbour whose own tests, from `grow --format json` or `covering --file <path> --function <name>`, assert nothing it produces, read with their stories | Pin it the same way | `grow --closes` rejects a region an own test entered on the base as `guarded`, so break a line of the region the pin is for, see its cited assertion fail, and restore it: [after the change](#after-the-change-what-it-left-unpinned) |
| A `red` row, or a touched region whose behaviour the task changes | Amend, replace or add the test whose assertion states the new behaviour: never pin it | `grow --closes` accepts it as failing on the code as it is; on a region an own test entered on the base, which the gate rejects as `guarded`, the run fails at the assertion that states the behaviour. The edit then makes it pass |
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

- **A test cites a hole.** It is written against a row `grow` named, or a region
  you judged unchecked, and names it. A test that closes nothing is not kept.
- **A rejected test does not stay.** Rejected for what it is, `uncited`,
  `outside`, `missed`, `foreign`, `passing` or `unstable`: delete it, or rewrite it and ask
  again. Rejected for the record, `unrecorded`, `stale` or `unknown`: run it and
  ask again.
- **The stop is set by risk, never by a ratio.** A coverage percentage is
  reported; no decision reads it.

What a test asserts, and how it reads, comes from the requirement, not the
code: the rules and examples, the state machine the code does not declare, the
invariants it keeps, and the rung a claim stands on are in
[writing](references/writing.md).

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

Read the first stderr line: `selected N of M`, or `declined:` with the reason
every file ran. Run both legs before you call the edit verified. Use the
repository's own script when it has one. To ask `covering` again once the edit
is in the file, pass the edited text with `--text <file>` so the ranges follow
it. [test selection](../variance-authority/references/test-selection.md)

## A test fails: find where it went

Take the failing test's file and name from the runner's output. When the stack
trace names the line, open the line. When it does not — the assertion failed on
a value made elsewhere, or the test passes when it should not — record that one
test and read its route:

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
| fails on some runs | nothing first: the record keeps the runs it read; when they name nothing, the same test until it has passed and thrown, twice each | `story --name <name> --compare outcome` |
| passes alone, fails with its file, or the other way | under `VARIANCE_AUTHORITY_STORY=alone` with `-t`, then `=file` without, twice each | `story --name <name> --compare alone,file` |
| behaves differently under a flag or a mock | each side under its own label, such as `=flag-on` | `story --name <name> --compare 1,flag-on` |

A listed difference holds on every reading of one side and on none of the
other: open the place it names. What differs between readings of one side is
counted on the last line and is not the cause.
[story](../variance-authority/references/story.md)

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
variance covering --since main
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
   line.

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
run the base; run those tests by name. Under Rstest every run is one: it reads
test files through Rspack, which janus does not serve yet. Jest 30 and Vite 8
resolve imports in Rust, so under them a deleted module is named unread and an
added one is not hidden.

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
- ⚪ ran only while its module loaded: as 🔴.
- ❔ a case ran it in text an edit wrote over: run the suite on the change and
  read again before you decide.

Code that ran is read for what it lost:

- 🟡 reached only from far, or 🟠 from a distance not measured: not a gap.
  Where the function is what the change is for, the red test belongs next to
  it.
- ▼ **no longer run** or ▽ **run by fewer cases**: a case that ran it at the
  base no longer does. Either the change removed what called it, and the pull
  request says so, or it is a regression to fix. The ▼ count holds regions whose
  case stopped before them too: rerun a stopped case before you call its
  regions lost.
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

## See which regions a test would not notice broken

```bash
variance proves --file src/permissions.test.ts -- <command>...
```

With `<command>` the command that runs the tests of that file, it breaks each
region the record says a test of the file entered, and does not already answer,
every way its kind allows:
a function returns nothing; a branch is skipped, and taken always, its
condition made `true` or `false`; a continuation or handler is skipped. Each
condition, operator and value of a function's own code is broken on its own
too, a fine break: a condition negated, `&&` and `||` swapped, a comparison at
its edge, a number bumped, a call statement or an object's property removed.
`--name <name>` asks one test of the file, and `--source <path>` breaks only the
regions of one source file; the two compose. Under Vitest the breaks share a few
runs: the file is served with each break behind a switch of its own, its tests
are split across as many runs as go at once, and each test that entered a
break is repeated in its run once per break its attempt with nothing broken
reached, with that switch on alone, then once more with nothing broken. A break
those runs cannot judge gets a run of its own, fewest other tests first, up to
20 breaks: one reached as its module loads, in a hook outside any test or in a
process the test starts, one
whose test failed or was skipped with nothing broken or ended its last attempt
otherwise than its first, one its test did not reach with the switch on, every
break entered by a test running `concurrent`, expected to fail, or repeated or
retried by the project, and every break under a runner without that seam. A
fine break gets no run of its own unless a shared run hung on it: one those
runs could not judge says so, and
under a runner without the seam a line under the rows counts the fine breaks
not tried. A run of its own serves every
test that entered the region, and four such runs go at once, so the asked
tests must be safe to run in parallel from one directory: the run with nothing
broken goes as wide, and a test that stops in only some of its copies is left
out, since its stop on a break could be the copies colliding. The break is served
to the processes the command starts, so `variance` writes no file of the
checkout, and the command records to a scratch directory, so the record stays
as it was; what the command itself writes in the checkout stays there. Each run
is judged by the record it leaves of how each test ended, in a scratch record
directory of its own, never by the command's exit code, so the command is one
that records, such as the runner under `variance`. A test that stops with
nothing broken, or leaves no record of how it ended, is left out with why; when
a region is to be broken, the ask is refused when none is left to judge, in a
checkout whose `variance.config.json` names a `cacheRoot`, which the runs would
record into, and on Windows, where a run stopped leaves what it started running.
The command is the asker's: one that runs more than the asked tests judges
every break by those tests too. Before any break, one run serves the file the
most of those tests entered with a throw first thing in each function a break
is planned in, so each test fails inside its own run. A test that still passes,
because it expects a throw or the code it calls catches one, leaves the canary
saying nothing: no survivor is vouched for, and every break is judged all the
same. So does a canary run that could not start, that no process read, or that
ran to its deadline, and the answer says so under its rows.

Each row is one break of a region, named by the break and labelled `verified`:
how many of the tests that entered it proved the break, and the names of those
that survived it. A region entered only by tests whose last recorded attempt passed
with no `expect` assertion counted is one row labelled `predicted`, `no expect
ran on its tests' last pass, so nothing proves it`, and none of its breaks is run: no
`expect` ran on that pass, and the record cannot say whether a break would make
the test crash, or reach an `expect` the pass did not, in a branch, a loop, a
`catch` or a callback, and fail it. So the row is predicted, not verified.
The count is of `expect` calls alone, so a test that checks with
`node:assert` or a helper that throws counts none and is predicted too; its
check failing is the crash the label leaves open, so the row says no break was
tried, not that the test checks nothing. A test the record kept no attempt
of, or whose last attempt passed with no count, from a runner that counts none
or a record made before it did, leaves every region it entered to be broken,
and a line under the rows counts those tests: Vitest and Rstest count every
attempt and Jest a passed one, but none counts a case run `concurrent`, nor
Rstest one that took its context's `expect`. A test predicts nothing until it is
recorded again when its file or a file it ran under has changed since, or a
module it loaded has changed in a region it entered or that no test entered.
`Survived` is a test that
passed with the region broken: its assertions read nothing that region does, or
accept what its break gives as well, as `not.toBe(2)` accepts `undefined`, or
the break changes nothing the test can see, as when the code is equivalent to
its break. The run cannot tell those apart, so read the region before you write
the assertion. `Proven` is a test that failed at an assertion in the asked test file: an
assertion read what the break changed. `Noticed by code` is a test that failed
anywhere else, as the source crashing on what the break gave or an assertion in
a helper: the break was felt, but no assertion of the file names it. `Failed
with no error named` is a test that failed where its runner named no error,
as a process exit or any failure under Jest and Playwright, which hand over
none: nothing says what stopped it, so no row reads proven there. After each
count the row says how those tests stopped, where its run's record says:
`at <path:line>` is the nearest line of the checkout the failure stopped at;
`timed out` is the runner's own limit, from a runner that records a limit
apart from a failure, Playwright among them; under the others a limit reads as
the line its error names. `Not reached` is a
test that passed the break without its run entering the region: that run did
not exercise it, so the pass says nothing about the test's assertions. `Not
judged` is a run that left no record of how the test ended. `Hung` is a break
that kept the test going past its deadline, five times as long as with nothing
broken and at least two seconds, so it was stopped after it read the broken
file: neither a pass nor a failure. The deadline scales from the whole unbroken
run, or, where the test repeats in a run its file's tests share, from its own
attempt with nothing broken. `not broken` names why a region was left alone: its source
changed since the recording, the record holds no one region at its lines, or no
process the command started read the file, which happens when a bundler or the
browser reads it rather than Node. The breaks past the cap are counted on a
line of their own. A break no test of the file proved is one the file does
not protect; it is the file's answer, so a test of another file may.

## Rules

- **Absent is not empty.** A refusal, an `unmeasured` distance or a `hole` is
  missing information, never *no test*.
- **The record is the last run.** After an edit to the test, its mocks or a file
  on its route, run it again before you quote its story or its coverage.
- **Every narrowing is a smaller claim.** The full suite is the only green that
  counts.
