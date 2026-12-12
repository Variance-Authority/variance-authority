# Judge a project's tests

How good the tests of a project or a package are, with no change in hand. The
answer names the tests that would let a defect through, and shows it for each.
Coverage alone is not that answer: it says what ran, not what would be noticed.

Ask the questions in this order. Each one narrows where the next one looks.
Measuring changes no tracked file: work that needs an edit happens in a
throwaway copy of the checkout, and tests are written only when the person asks.

## 1. Which layers are there, and which have a record?

A layer is a kind of test the project runs: unit, integration, component,
browser, visual. `variance coverage` lists each recorded suite with its kind and
the commit it was recorded at. Compare that list with the test commands the
project declares.

| Signal | Move |
|---|---|
| A suite has no record, and `variance.config.json` gives it `"carry": "share"` | `variance share --suite <name>` fetches the mainline's, with no run |
| A suite has no record and is wrapped | Run it once |
| An answer is `stale`, or recorded some commits before `HEAD` | Run the suite again |
| A suite is not wrapped, or cannot run here | List it as not judged, with the reason |

**Go on when** every suite has a record or is listed as not judged. A shared
mainline record is enough to measure; only a suite a change has touched since
needs running again. [Fill a gap](../../variance-authority/references/recording-gaps.md)

## 2. What does each package and each layer run?

```bash
variance coverage --packages
variance coverage --suite unit --packages
```

Fill one table, a row for each package and a column for each layer, before you
look closely at any one place. The rows come from the packages the workspace
declares, not from the record: a package no suite runs, a plugin folder with no
tests and source in another language are rows too, marked not judged. A project
with one package takes its top source folders as rows. `one kind alone` counts
what a single layer runs, and `recorded by no suite` the folders none does.
An `own` share is over every source file in the package's folder, generated
and helper files and files no suite loaded among them, so what it leaves is not
yet untested behaviour. `nothing` is what no case called into, files no suite
loaded included and code that ran only while its module loaded; `not in band`, under a band, also holds what tests outside the band
ran, so a never-run finding is read from the answer without a band. Name the
files a share leaves before you report any of it as never run.

**Go on when** no package and no layer is missing from the table. A region no
case ran is a finding as it stands; the next questions are about what ran.

## 3. Which places to look at?

A place is chosen by a measured row of an answer, never by where a user or a
caller comes in. For each package, ask its outermost recorded layer: browser
before component, component before integration, unit when it has nothing else.

```bash
variance coverage --suite e2e --from packages/cart --fan-in
variance covering --file packages/cart/src/checkout.ts
```

Name the package's outermost suite and its folder. `--from` starts at the entry
points the package declares, so a package with only unit tests is read from what
it exports. Its `source:` line says when it found none and took every file; take
the rows as they stand then. `most regions only one test file ran`
lists the files that layer holds by a thread; take the top ones that carry the
package's own behaviour. `covering` names the cases of every layer that ran
them. The titles of those cases say what a place is for; they do not choose it.

Take a few places from each package before a second round in any.

To see a package's functions in one list, give `grow` its folder:

```bash
variance grow --file packages/cart
```

It lists them longest first, each with how many of its package's cases and
other packages' cases ran it, whether a story said what it was handed, and how
many breaks of it a kept `proves` verdict says survived. Under the list it
counts the functions no story has read and the files no `proves` verdict has
judged, with the command that would read each. `grow` runs nothing. A function's
length is the size of the place, not a measurement of how well it is tested.

To judge an experience rather than a package, give `grow` the test or journey
that walks it: `variance grow --entered-by e2e/checkout.spec.ts` lists the
functions its cases entered in the same rows, and `:<name>` after the file
narrows it to one case.

**Go on when** every place carries the row that chose it and its number, such
as `checkout.ts, 42 regions only one test file ran`. An entry point, a file
name or a guess is not a measurement. The rule goes in the report, and a sample
is called a sample.

## 4. Would a test notice its code broken?

```bash
variance covering --file src/cart.ts --line 42 --suite unit
variance proves --file src/cart.test.ts --source src/cart.ts -- <the command that runs and records that file>
```

`--source` keeps the ask to the place you chose; a whole test file can take many
minutes. `proves` breaks only the regions a test of the asked file entered, so
ask it once for each test file of the layer `covering` names for the place: a
break survives only where it survived every ask that tried it, and the place is
judged only where each of its regions was tried. Read the canary first, as
[the steps](../SKILL.md#see-which-regions-a-test-would-not-notice-broken) say. It breaks the code under any runner whose files Node reads, and
under Rstest and a `vite build`, whose bundlers read source themselves, through
the recording that hands them the broken text.

| Row | What it says |
|---|---|
| A whole region's break `failed` | The test needs that code to run. It does not say the test checks the result |
| A fine break `proven` | A check read what the break changed |
| `survived` | The test passed with the code broken: a candidate, when no test the command ran failed on it |
| `noticed by code` | Code stopped the test, in the source or on a line of the test, and no check rejected the value: neither strong nor weak |
| `not broken`, `hung`, `not judged`, `not reached` | Not asked. Never count it as strong or as weak |

**Where `proves` tries no fine breaks**, on the runners
[its section](../SKILL.md#see-which-regions-a-test-would-not-notice-broken)
names, and wherever it judged nothing, make the fine break by hand in the
throwaway copy, installed and built on its own so its runs leave this
checkout's record alone: one condition, operator or value, at a place question
3 chose, then run the tests `covering` names for the line. First put a throw on
that line: a test that still passes does not load or reach the edited code, and
its rows are not judged. This is for the chosen places only, never for the whole
project, and a place the hand breaks did not reach stays not judged.

**A `survived` row whose test loads the package's built output**, not the
source `proves` broke, is not judged: read the test's imports before you report
the row.

**A candidate counts when** you have read the region, the break changes
something a caller can see, the break ran under every test file of its layer
that `covering --line --suite` names for the line, asked once for each suite of
that kind, not only the nearest, and
every one of them passed, and you can name the test file and the case that ran it and passed. A test that
reads as if it checks nothing, such as an `expect` with no `await`, is a
candidate only after that run: a rejected promise can still fail the run.

## 5. Which inputs did no test hand over?

```bash
variance covering --file src/cart.ts --function removeItem
VARIANCE_AUTHORITY_STORY=1 <runner> src/cart.test.ts src/checkout.test.ts
variance grow --file src/cart.ts --function removeItem
```

Ask this of the chosen places whatever question 4 could judge: a test can check
its result well and still never hand over an empty list. Record only the test
files `covering` names, then read the "Values" section of `grow`. Without
[stories](../../variance-authority/references/story.md) it says `unread`.

**A class counts when** a caller can reach it and you can name the line that
treats it differently, and the cases that ran that line without it.

## 6. Does another layer hold it?

Ask `variance covering --file <path> --line <n>` for the cases of every suite.
Then put the same break under each other layer as question 4 does under its
own: one `variance proves --file <test file> --source <path> -- <its runner>`
for each test file `covering --line --suite <suite>` names, asked for each suite
of that kind, or look for the
same input there.

Write the answer as one of the marks of [the plan's ledger](plan.md#write-every-miss-in-one-ledger):

| Answer | Mark |
|---|---|
| A case of another layer reads `proven` on the break, or a check of its rejects the changed value, or it hands the input over and checks the result | Held elsewhere, and the name of that case |
| The break ran under every test `covering` names for the line, and none noticed it | Confirmed, with the break |
| A case of another layer fails only as `noticed by code`, which is neither strong nor weak | *Does a test notice?*, with what failed |
| No other layer runs the line, and the break was not run | *Does a test notice?*, with that evidence |
| The other layer could not be asked | *Does a test notice?*, and why it was not asked |

Lower layers are the place for classes of input and branches, upper layers for
wiring, flow and what the user sees.

## 7. The report

The package table and the weak tests are both tables, so a missing name shows
as an empty cell rather than as a sentence that reads complete.

- **The table** of question 2, never trimmed: each cell judged, sampled or not
  judged, and why. A package or a layer the report does not reach stays, marked
  not judged.
- **How the places were chosen**: each place with the row that chose it and its number.
- **Weak tests**, one row each, by package and layer:

  | Test file › case | Source line | Break or missing input | Other layers |
  |---|---|---|---|

  For a break, the case is the one question 4 named when its candidate counted.
  For a missing input, it is a case that ran the line without that input, as
  question 5 says. The break is the line before and after; a missing input
  names the line that treats it differently. Other layers carries question 6's
  mark with what it names: the case that holds it, the break, or, for *Does a
  test notice?*, why. A source line with no case to name is not a weak test:
  it goes under code no test ran when no case called into it, and is listed
  under the place as not judged otherwise.
- **Code no test ran**, from question 2, where it carries the package's own
  behaviour: the file and lines, and the layers that could reach it. These are
  the files no suite loaded, from question 2, and the lines `covering` calls
  `unwalked` in every suite that loaded the file; a suite with no record is
  named as not asked. A `loaded` range ran while its module
  loaded and no case called into it: list it apart, with the layers that loaded
  it, never as unrun. A line `covering` holds only at file grain is reported as
  not judged, never as unrun.
- **What is strong**: only a place where `proves` tried fine breaks in every
  region, every one reads `proven` and none `survived`, and no ask says a break
  was `not tried`, with the number of `proven` rows. A whole region's `failed`
  and `noticed by code` count for neither. Where a region has no fine break,
  the place's strength is not judged, and
  breaks made by hand go beside that verdict as tried and caught, such as
  `12 of 12 caught`.
  A place with a `survived` row question 4 does not count, such as one whose
  test loads built output, is not judged, and the row is named with its reason.
- **What to do first**: the gaps whose defect would cost a user most.

Measuring ends with the report. Acting on it, writing a test for a gap or
deleting a duplicate, starts only when the person asks for it.

Whether a test does what its name says is another question, for a test already
named here: [hold a test against what its name
says](../SKILL.md#hold-a-test-against-what-its-name-says).
