# Judge a project's tests

The order for a judgement with no change in hand: how good the tests of a
project or a package are, and what to write first.

## 1. Record the checkout you judge

Run every suite the project declares once, through the wrapped runner, on the
checkout you judge. Every later step reads that record. An answer made over an
older record says so: a `stale` frame, lines `written` since the recording, or
a record some commits before `HEAD`. Run again rather than narrowing the
judgement to the files the old record still matches.
[Fast, Smart, Deep](../../variance-authority/references/fsd.md) says what each
gap costs to fill.

## 2. Where no test ran

```bash
variance coverage
variance coverage --packages
```

`coverage` gives the share of regions no case ran and the folders no suite
recorded, and `--format json` names every file. In a workspace, `--packages`
gives each package's share, and counts below the table the packages no test ran
at all. A region no case ran is a finding as it
stands, and the next step breaks only what ran: [Improve a file's coverage](../SKILL.md#improve-a-files-coverage)
reads one file closer.

## 3. Which tests would not notice their code broken

```bash
variance coverage --fan-in
variance covering --file src/cart.ts
variance proves --file src/cart.test.ts -- vitest run src/cart.test.ts   # or jest, rstest run
```

The thin end of `coverage --fan-in` is the regions one test file ran, one
deletion from unobserved. Take the test files `covering --file` names for those
files, and ask `proves` of each, as
[the steps](../SKILL.md#see-which-regions-a-test-would-not-notice-broken)
say. Once the canary has fired, each `survived` row is a test that ran a region
and passed with it broken: the measure of a test's strength. Read the region
before reporting it: a break that changes nothing the test should notice is not
a finding. `proves` breaks the code under any runner whose files Node reads, and
under Rstest and a `vite build`, whose bundlers read source themselves, through
the recording that hands them the broken text.

## 4. Which values no test hands a function

```bash
variance covering --file src/cart.ts --function removeItem
VARIANCE_AUTHORITY_STORY=1 vitest run src/cart.test.ts src/checkout.test.ts   # or jest, rstest run
variance grow --file src/cart.ts --function removeItem
```

For the functions the earlier steps point at, record every test file `covering`
names with their [stories](../../variance-authority/references/story.md), then
read `grow`'s "Values" section; without stories it says `unread`. Confirm each class it names against the code, as
[before you edit](../SKILL.md#before-you-edit-understand-then-turn-it-red)
says; some no caller can reach.

## 5. Whether a test does what its name says

[Hold a test against what its name says](../SKILL.md#hold-a-test-against-what-its-name-says)
is the order, for the tests the earlier steps named.

## The report

Name each finding with the command and the line of its answer: a survivor, a
class no case handed, a region no case ran where it matters. A defect found by
reading stays a candidate until a test that fails on the code as it is shows
it. The tests to write first are the ones a survivor or a missing class asks
for, each a pin or a red test as the steps say.
