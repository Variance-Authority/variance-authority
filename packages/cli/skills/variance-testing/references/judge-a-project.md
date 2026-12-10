# Judge a project's tests

[The steps](../SKILL.md#judge-a-projects-tests) say when to read this page. It
is the order for a judgement with no change in hand: how good the tests of a
project or a package are, and what to write first. Coverage answers only the
first step. The record answers the rest: whether a test notices its code
broken, and which values no test hands it.

## 1. Record the checkout you judge

Run the project's own test command once, through the wrapped runner, on the
checkout you judge. Every later step reads that record. An answer made over an
older record says so: a `stale` frame, lines `written` since the recording, or
a record some commits before `HEAD`. Run again rather than narrowing the
judgement to the files the old record still matches.
[Fast, Smart, Deep](../../variance-authority/references/fsd.md) says what each
gap costs to fill.

## 2. Where no test ran

```bash
variance coverage --packages
```

It gives each package's share of regions no case ran. Read the weakest
packages' files closer with `variance covering --file <path> --suite <name>`,
whose states [Improve a file's coverage](../SKILL.md#improve-a-files-coverage)
lists. A test that drives the code from a
browser or a process it starts leaves no record of what it ran there, so
`unwalked` under such a test is a gap in the record, not in the tests:
[recording gaps](../../variance-authority/references/recording-gaps.md).

Coverage says where to look, never how good a test is: a region a case ran
and nothing checks reads the same as one an assertion pins.

## 3. Which tests would not notice their code broken

```bash
variance proves --file src/permissions.test.ts -- vitest run src/permissions.test.ts
```

Pass, after `--`, the command that runs that file and records. Ask it of the test files that guard what the project's users reach most:
the entries `variance ask packages` names, and the files `variance ask uses`
finds the most importers of. Each `survived` row is a test that ran a region
and passed with it broken. This is the measure of a test's strength, and the
finding to report. Read [the steps](../SKILL.md#see-which-regions-a-test-would-not-notice-broken)
before the first answer: the canary comes first, and only `survived` counts.

## 4. Which values no test hands a function

```bash
variance grow --file src/cart.ts --function removeItem
```

For the functions the earlier steps point at, read the "Values" section: each
class of value a guard tells apart that no case handed, with the guard's line.
Confirm each against the code, as
[before you edit](../SKILL.md#before-you-edit-understand-then-turn-it-red)
says; some no caller can reach.

## 5. Whether a test does what its name says

`variance ask test-claims` answers, for one test, what it claims, runs, adds
and passes by. [Hold a test against what its name
says](../SKILL.md#hold-a-test-against-what-its-name-says) is the order.

## The report

Name each finding with the command and the line of its answer: a survivor, a
class no case handed, a region no case ran where it matters. A defect found by
reading stays a candidate until a test that fails on the code as it is shows
it. The tests to write first are the ones a survivor or a missing class asks
for, each a pin or a red test as the steps say.
